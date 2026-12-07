// packages/cli/src/application/external-mcp/ledger-lock.ts
//
// A lock across processes for the approval spend check and the `started` append. It is a
// directory created with mkdir, which is atomic on one filesystem, so two kit processes on
// one checkout cannot both hold it.
//
// The holder writes a claim into the lock directory: its own process id and a nonce unique
// to this acquisition. The claim answers two questions the directory alone cannot. A lock is
// reclaimed only when the process that holds it no longer exists: elapsed time alone never
// reclaims a lock, because a holder stalled inside its critical section still holds it, and
// a taker would overlap it — a caller that cannot get the lock is refused instead. A release
// removes only the claim that names this acquisition: a lock that was reclaimed and taken
// again is left for its new holder. The claim goes first and the directory only once empty
// (rmdir, never a recursive rm), so no removal path can take a live holder's lock with it.
// A claim that cannot be read is reclaimed on the stale-time fallback: a lock whose holder
// cannot be named cannot be proven held.
//
// One residual race is accepted and documented: between a reclaimer reading a dead holder's
// claim and removing it, another reclaimer can finish the same removal while a waiter takes
// the name and writes its own claim; the first reclaimer then removes the new holder's
// claim. Fitting that window takes four filesystem operations in sequence between two of
// this process's own, and closing it needs a kernel-provided lock. Every other ordering is
// safe: a live holder is never reclaimed, and no release removes a claim it did not write.
//
// Waiting is bounded: a caller that cannot get the lock refuses its call rather than run it
// without the check.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

export const LEDGER_LOCK_PATH = path.join('.ai-kit', 'state', 'external-mcp', 'spend.lock');
export const LEDGER_WAIT_MS = 5_000;
const POLL_MS = 25;
const STALE_MS = 30_000;

/** The holder's claim inside the lock directory: its process id, a nonce per acquisition, and optionally a start‑time identity. */
const HOLDER_FILE = 'holder';

export class LedgerLockedError extends Error {
  constructor() {
    super('the approval ledger is locked by another call');
    this.name = 'LedgerLockedError';
  }
}

function holderFile(dir: string): string {
  return path.join(dir, HOLDER_FILE);
}

/**
 * Returns a string that uniquely identifies the start of a process. On Linux it is the
 * "starttime" field (22) from /proc/<pid>/stat. On other platforms we fall back to the
 * output of `ps -o lstart=`. If the information cannot be obtained, undefined is returned.
 */
async function getProcessStartIdentity(pid: number): Promise<string | undefined> {
  // Try Linux /proc method first.
  try {
    const stat = await fs.readFile(`/proc/${pid}/stat`, 'utf8');
    // The second field is the command name in parentheses and may contain spaces.
    const afterParen = stat.slice(stat.lastIndexOf(')') + 1).trim();
    const parts = afterParen.split(/\s+/);
    // Field 22 becomes index 19 after removing the first two fields (pid, comm).
    const startTime = parts[19];
    if (startTime) return startTime;
  } catch {
    // Not Linux or /proc unavailable – fall back.
  }
  try {
    const out = execSync(`ps -o lstart= -p ${pid}`, { encoding: 'utf8' }).trim();
    return out.length ? out : undefined;
  } catch {
    return undefined;
  }
}

/** The holder's claim, or undefined when no readable claim is in the directory. */
async function readHolder(
  dir: string,
): Promise<{ pid: number; nonce: string; identity?: string } | undefined> {
  let text: string;
  try {
    text = await fs.readFile(holderFile(dir), 'utf8');
  } catch {
    return undefined;
  }
  const lines = text.trim().split('\n');
  const pidText = lines[0];
  const nonce = lines[1];
  const identity = lines[2];
  const pid = pidText === undefined ? Number.NaN : Number(pidText);
  if (!Number.isInteger(pid) || pid <= 0 || nonce === undefined || nonce.length === 0) {
    return undefined;
  }
  return { pid, nonce, identity: identity?.trim() ?? undefined };
}

/** Whether the process that wrote a claim still exists. A probe the kernel refuses for
 *  another reason (another user's process) reads as alive: a wrongly‑kept lock is waited on
 *  and refused, never wrongly taken. */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

/** Whether the lock is abandoned: its holder's process no longer exists, or its start
 *  identity differs from the recorded one, or the claim cannot be read and the directory
 *  is older than the stale limit. A holder that still exists and matches its start identity
 *  keeps the lock however long it has been held. */
async function abandoned(dir: string): Promise<boolean> {
  const holder = await readHolder(dir);
  if (holder !== undefined) {
    if (!processAlive(holder.pid)) return true;
    if (holder.identity !== undefined) {
      const current = await getProcessStartIdentity(holder.pid);
      if (current !== undefined && current !== holder.identity) return true;
    }
    return false;
  }
  try {
    const info = await fs.stat(dir);
    return Date.now() - info.mtimeMs > STALE_MS;
  } catch {
    // It was released while being read; the next round of the loop will tell.
    return false;
  }
}

/** Removes an abandoned lock. The claim is re‑read first, so a lock taken between the
 *  abandoned check and this removal is left for its new holder. The claim goes first and
 *  the directory only once empty, so no other process can take the name meanwhile. */
async function reclaim(dir: string): Promise<void> {
  const holder = await readHolder(dir);
  if (holder !== undefined) {
    const alive = processAlive(holder.pid);
    let sameIdentity = true;
    if (holder.identity !== undefined) {
      const current = await getProcessStartIdentity(holder.pid);
      sameIdentity = current !== undefined && current === holder.identity;
    }
    if (alive && sameIdentity) return; // still valid holder
  }
  try {
    await fs.rm(holderFile(dir), { force: true });
    await fs.rmdir(dir);
  } catch {
    // Another reclaimer finished first, or a holder took the name: the loop re‑reads either way.
  }
}

async function acquire(dir: string, waitMs: number): Promise<string> {
  const deadline = Date.now() + waitMs;
  const nonce = randomUUID();
  const myIdentity = await getProcessStartIdentity(process.pid);
  for (;;) {
    let created = false;
    try {
      await fs.mkdir(dir);
      created = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    if (created) {
      // The directory is ours: name this acquisition in it, so a reclaimer can tell a dead
      // holder from a stalled live one, and a release can tell its own claim from a later one.
      try {
        const content = `${process.pid}\n${nonce}\n${myIdentity ?? ''}\n`;
        await fs.writeFile(holderFile(dir), content, 'utf8');
      } catch (err) {
        await fs.rmdir(dir).catch(() => undefined);
        throw err;
      }
      return nonce;
    }
    if (Date.now() >= deadline) throw new LedgerLockedError();
    if (await abandoned(dir)) {
      await reclaim(dir);
      continue;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** Removes only this acquisition's own claim: the claim goes first and the directory only
 *  once empty. A lock re‑taken under the name is left for its new holder. */
async function release(dir: string, nonce: string): Promise<void> {
  const holder = await readHolder(dir);
  if (holder === undefined || holder.nonce !== nonce) return;
  try {
    await fs.rm(holderFile(dir), { force: true });
    await fs.rmdir(dir);
  } catch {
    // Already released, or re‑taken faster than this release could read it: nothing to undo.
  }
}

export async function withLedgerLock<T>(
  projectRoot: string,
  work: () => Promise<T>,
  waitMs: number,
): Promise<T> {
  const dir = path.join(projectRoot, LEDGER_LOCK_PATH);
  await fs.mkdir(path.dirname(dir), { recursive: true });
  const nonce = await acquire(dir, waitMs);
  try {
    return await work();
  } finally {
    await release(dir, nonce);
  }
}
