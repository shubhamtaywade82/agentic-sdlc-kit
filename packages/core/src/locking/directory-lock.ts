// packages/core/src/locking/directory-lock.ts
//
// A lock across processes on one filesystem, implemented as a directory created with mkdir,
// which is atomic. The holder writes a claim into the directory: its process id, a nonce unique
// to this acquisition, and, where the platform reports it, the start identity of its process.
// A lock is reclaimed only when the process that holds it no longer exists, or its process id
// now belongs to a process that started later (the id was reused). Elapsed time alone never
// reclaims a live holder: a holder stalled inside its critical section still holds the lock, and
// a taker would overlap it — a caller that cannot get the lock times out instead. A release
// removes only the claim that names this acquisition: a lock that was reclaimed and taken again
// is left for its new holder.
//
// One residual race is accepted and documented: between a reclaimer reading a dead holder's
// claim and removing it, another reclaimer can finish the same removal while a waiter takes the
// name and writes its own claim; the first reclaimer then removes the new holder's claim.
// Closing that window needs a kernel-provided lock. Every other ordering is safe: a live holder
// is never reclaimed, and no release removes a claim it did not write.
//
// A stale regular file at the lock path — a lock left by an older kit version that used files
// rather than directories — is reclaimed with unlink. unlink cannot remove a directory, so a
// concurrently created live lock directory is never removed by that path.

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

export interface DirectoryLockOptions {
  readonly waitMs?: number;
  readonly pollMs?: number;
  readonly staleMs?: number;
}

export class DirectoryLockTimeoutError extends Error {
  constructor() {
    super('the directory lock is held by another call');
    this.name = 'DirectoryLockTimeoutError';
  }
}

const DEFAULT_WAIT_MS = 5_000;
const DEFAULT_POLL_MS = 25;
const DEFAULT_STALE_MS = 30_000;
// A waiting caller polls every POLL_MS, and off Linux reading an identity spawns `ps`. The answer
// is therefore reused for this long; a reused process id is noticed within this window.
const IDENTITY_TTL_MS = 1_000;
const IDENTITY_CACHE_LIMIT = 64;
const HOLDER_FILE = 'holder';

const execFileAsync = promisify(execFile);

interface Holder {
  readonly pid: number;
  readonly nonce: string;
  readonly identity: string | undefined;
}

const identityCache = new Map<number, { value: string | undefined; at: number }>();

function holderFile(dir: string): string {
  return path.join(dir, HOLDER_FILE);
}

/** The start identity of process `pid`, or undefined when none can be read. On Linux it is
 *  field 22 of /proc/<pid>/stat (clock ticks since boot); elsewhere, `ps -o lstart=`. */
async function readStartIdentity(pid: number): Promise<string | undefined> {
  try {
    const stat = await fs.readFile(`/proc/${pid}/stat`, 'utf8');
    // The command name is in parentheses and may contain spaces, so count from the last ')'.
    // After it, field 3 (state) is index 0, which makes field 22 index 19.
    const startTime = stat
      .slice(stat.lastIndexOf(')') + 1)
      .trim()
      .split(/\s+/)[19];
    if (startTime) return startTime;
  } catch {
    // Not Linux, or no such process under /proc: ask ps below.
  }
  try {
    const { stdout } = await execFileAsync('ps', ['-o', 'lstart=', '-p', String(pid)]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

/** The start identity of process `pid`, reused for IDENTITY_TTL_MS. */
export async function processStartIdentity(pid: number): Promise<string | undefined> {
  const hit = identityCache.get(pid);
  if (hit !== undefined && Date.now() - hit.at < IDENTITY_TTL_MS) return hit.value;
  const value = await readStartIdentity(pid);
  if (identityCache.size >= IDENTITY_CACHE_LIMIT) identityCache.clear();
  identityCache.set(pid, { value, at: Date.now() });
  return value;
}

/** The holder's claim, or undefined when no readable claim is in the directory. */
async function readHolder(dir: string): Promise<Holder | undefined> {
  let text: string;
  try {
    text = await fs.readFile(holderFile(dir), 'utf8');
  } catch {
    return undefined;
  }
  const [pidText, nonce, identity] = text.trim().split('\n');
  const pid = pidText === undefined ? Number.NaN : Number(pidText);
  if (!Number.isInteger(pid) || pid <= 0 || nonce === undefined || nonce.length === 0) {
    return undefined;
  }
  return { pid, nonce, identity: identity?.trim() || undefined };
}

/** Whether the process that wrote a claim still exists. A probe the kernel refuses for another
 *  reason (another user's process) reads as alive: a wrongly-kept lock is waited on and refused,
 *  never wrongly taken. */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

/** Whether the claimed holder is still the process that wrote the claim: its process id is alive,
 *  and, when the claim recorded a start identity, the process at that id still carries it. An
 *  identity that cannot be read now keeps the holder, for the same reason as above. */
async function holderLive(holder: Holder): Promise<boolean> {
  if (!processAlive(holder.pid)) return false;
  if (holder.identity === undefined) return true;
  const current = await processStartIdentity(holder.pid);
  return current === undefined || current === holder.identity;
}

/** Whether the lock is abandoned: its holder is no longer live, or the claim cannot be read and
 *  the directory is older than the stale limit. A live holder keeps the lock however long it has
 *  been held. */
async function abandoned(dir: string, staleMs: number): Promise<boolean> {
  const holder = await readHolder(dir);
  if (holder !== undefined) return !(await holderLive(holder));
  try {
    const info = await fs.stat(dir);
    return Date.now() - info.mtimeMs > staleMs;
  } catch {
    // It was released while being read; the next round of the loop will tell.
    return false;
  }
}

/** Removes an abandoned lock. The claim is re-read first, so a lock taken between the abandoned
 *  check and this removal is left for its new holder. The claim goes first and the directory only
 *  once empty, so no other process can take the name meanwhile. */
async function reclaim(dir: string): Promise<void> {
  const holder = await readHolder(dir);
  if (holder !== undefined && (await holderLive(holder))) return;
  try {
    await fs.rm(holderFile(dir), { force: true });
    await fs.rmdir(dir);
  } catch {
    // Another reclaimer finished first, or a holder took the name: the loop re-reads either way.
  }
}

/** Removes a stale regular file at the lock path left by an older kit version, and reports
 *  whether it did. A fresh file is a live old-version holder: it is waited on, never stolen. */
async function reclaimLegacyFile(dir: string, staleMs: number): Promise<boolean> {
  const info = await fs.lstat(dir).catch(() => null);
  if (info === null || info.isDirectory()) return false;
  if (Date.now() - info.mtimeMs <= staleMs) return false;
  await fs.unlink(dir).catch(() => undefined);
  return true;
}

/** Names this acquisition in the directory it has just created. */
async function writeClaim(
  dir: string,
  nonce: string,
  identity: string | undefined,
): Promise<void> {
  try {
    await fs.writeFile(holderFile(dir), `${process.pid}\n${nonce}\n${identity ?? ''}\n`, 'utf8');
  } catch (err) {
    await fs.rmdir(dir).catch(() => undefined);
    throw err;
  }
}

async function acquire(
  dir: string,
  waitMs: number,
  pollMs: number,
  staleMs: number,
): Promise<string> {
  const deadline = Date.now() + waitMs;
  const nonce = randomUUID();
  const identity = await processStartIdentity(process.pid);
  for (;;) {
    let created = false;
    try {
      await fs.mkdir(dir);
      created = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    if (created) {
      await writeClaim(dir, nonce, identity);
      return nonce;
    }
    if (Date.now() >= deadline) throw new DirectoryLockTimeoutError();
    if (await reclaimLegacyFile(dir, staleMs)) continue;
    if (await abandoned(dir, staleMs)) {
      await reclaim(dir);
      continue;
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** Removes only this acquisition's own claim: the claim goes first and the directory only once
 *  empty. A lock re-taken under the name is left for its new holder. */
async function release(dir: string, nonce: string): Promise<void> {
  const holder = await readHolder(dir);
  if (holder === undefined || holder.nonce !== nonce) return;
  try {
    await fs.rm(holderFile(dir), { force: true });
    await fs.rmdir(dir);
  } catch {
    // Already released, or re-taken faster than this release could read it: nothing to undo.
  }
}

/**
 * Run `work` while holding a cross-process directory lock at `dir`. Waiting is bounded; a caller
 * that cannot get the lock throws `DirectoryLockTimeoutError` rather than running the work
 * without it. The parent directory is created when missing.
 */
export async function withDirectoryLock<T>(
  dir: string,
  work: () => Promise<T>,
  options: DirectoryLockOptions = {},
): Promise<T> {
  await fs.mkdir(path.dirname(dir), { recursive: true });
  const nonce = await acquire(
    dir,
    options.waitMs ?? DEFAULT_WAIT_MS,
    options.pollMs ?? DEFAULT_POLL_MS,
    options.staleMs ?? DEFAULT_STALE_MS,
  );
  try {
    return await work();
  } finally {
    await release(dir, nonce);
  }
}
