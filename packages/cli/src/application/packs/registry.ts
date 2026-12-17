// packages/cli/src/application/packs/registry.ts
//
// The project pack registry behind `kit packs install | remove | list`. Installing copies a local pack directory to
// `.ai-kit/packs/<id>/` and pins its digest in `.ai-kit/packs.lock.json`. Before anything is written, the candidate
// is judged against the shipped set plus every installed pack: it must be admitted, and it must not make any pack
// that loads today stop loading. Removing drops the pin first, so a half-removed directory is unlocked and loads
// nothing. Listing re-digests every pin. Installation takes a local path only: there is no remote index or fetch,
// so the trust decision is the operator's choice of source. The pin protects the installed copy afterwards.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  INSTALLED_PACKS_RELATIVE,
  loadPackSet,
  readInstalledPacks,
  readPackDirectory,
  readPackLock,
  readPackTree,
  writePackLock,
  type InstalledPacksRead,
  type PackFile,
  type PackSource,
} from '@agentic-sdlc-kit/core';
import { describeDiagnostics, SHIPPED_PACK_DIR } from '../first-party-packs.js';
import { VERSION } from '../version.js';

const MANIFEST_FILE = 'pack.yml';
const PACK_ID = /^[a-z][a-z0-9-]*$/;
const MAX_ID_LENGTH = 64;

export type Refusal = { readonly ok: false; readonly message: string };
export type Outcome<T> = ({ readonly ok: true } & T) | Refusal;

export interface Installed {
  readonly id: string;
  readonly digest: string;
}

interface Staged {
  readonly dirName: string;
  readonly files: readonly PackFile[];
  readonly digest: string;
  readonly source: PackSource;
}

export async function installPack(root: string, sourceDir: string): Promise<Outcome<Installed>> {
  const staged = await stagePack(sourceDir);
  if (!staged.ok) return staged;
  const current = await readInstalledPacks(root);
  const blocked = installBlocker(current, staged.dirName);
  if (blocked !== undefined) return refuse(blocked);
  const shipped = await readPackDirectory(SHIPPED_PACK_DIR);
  if (shipped.diagnostics.length > 0) {
    return refuse(`cannot judge the candidate: the shipped packs are not fully readable: ${describeDiagnostics(shipped.diagnostics)}`);
  }
  const verdict = judgeCandidate(shipped.sources, current.sources, staged.source);
  if (!verdict.ok) return verdict;
  if (!isLockableId(verdict.id)) {
    return refuse(`${verdict.id} is not a valid pack id: kebab-case, at most ${MAX_ID_LENGTH} characters`);
  }
  return writeInstall(root, staged, verdict.id);
}

/** An id the lock schema accepts. Admission checks the format but not the length, so both are checked here. */
function isLockableId(id: string): boolean {
  return PACK_ID.test(id) && id.length <= MAX_ID_LENGTH;
}

export async function removePack(root: string, id: string): Promise<Outcome<{ readonly id: string }>> {
  if (!isLockableId(id)) return refuse(`invalid pack id "${id}"`);
  const lock = await readPackLock(root);
  if (!lock.ok) return refuse(`cannot remove ${id}: the lock is invalid: ${lock.message}`);
  if (!lock.lock.packs.some((p) => p.id === id)) return refuse(`${id} is not installed`);
  // Drop the pin first. If the directory removal then fails, the leftover directory is unlocked and loads nothing.
  try {
    await writePackLock(root, {
      schema: lock.lock.schema,
      schemaVersion: lock.lock.schemaVersion,
      packs: lock.lock.packs.filter((p) => p.id !== id),
    });
  } catch (error) {
    return refuse(`cannot remove ${id}: the lock could not be written, so the pack is unchanged: ${errorText(error)}`);
  }
  try {
    await fs.rm(path.join(root, INSTALLED_PACKS_RELATIVE, id), { recursive: true, force: true });
  } catch (error) {
    return refuse(`${id} is unpinned, but its directory could not be deleted: ${errorText(error)}`);
  }
  return { ok: true, id };
}

export async function listPacks(root: string): Promise<InstalledPacksRead> {
  return readInstalledPacks(root);
}

async function stagePack(sourceDir: string): Promise<Outcome<Staged>> {
  const dir = path.resolve(sourceDir);
  const tree = await readPackTree(dir);
  if (!tree.ok) return refuse(`cannot install ${dir}: ${tree.refusal}: ${tree.message}`);
  const manifest = tree.files.find((f) => f.path === MANIFEST_FILE);
  if (manifest === undefined) return refuse(`cannot install ${dir}: ${MANIFEST_FILE} is absent`);
  const source: PackSource = {
    dirName: path.basename(dir),
    source: path.join(dir, MANIFEST_FILE),
    text: manifest.bytes.toString('utf8'),
  };
  return { ok: true, dirName: source.dirName, files: tree.files, digest: tree.digest, source };
}

/** A reason the install cannot start, before the candidate is even judged. Undefined when it may proceed. */
function installBlocker(current: InstalledPacksRead, dirName: string): string | undefined {
  if (current.diagnostics.some((d) => d.refusal === 'lock-invalid')) {
    return `the lock is invalid; repair or remove ${path.join('.ai-kit', 'packs.lock.json')} before installing`;
  }
  if (current.entries.some((e) => e.id === dirName)) return `${dirName} is already installed; remove it first`;
  return undefined;
}

/**
 * Admits the candidate only if the merged set adds no refusal. A diagnostic is fresh when its source was not
 * already refused before the candidate arrived, so a shipped pack the candidate would knock out is caught too.
 */
function judgeCandidate(
  shipped: readonly PackSource[],
  installed: readonly PackSource[],
  candidate: PackSource,
): Outcome<{ readonly id: string }> {
  const before = loadPackSet([...shipped, ...installed], VERSION);
  const after = loadPackSet([...shipped, ...installed, candidate], VERSION);
  const refusedBefore = new Set(before.diagnostics.map((d) => d.source));
  const fresh = after.diagnostics.filter((d) => !refusedBefore.has(d.source));
  if (fresh.length > 0) return refuse(`would refuse: ${describeDiagnostics(fresh)}`);
  const admitted = after.packs.find((p) => p.source === candidate.source);
  if (admitted === undefined) return refuse(`candidate ${candidate.source} was not admitted`);
  return { ok: true, id: admitted.manifest.id };
}

async function writeInstall(root: string, staged: Staged, id: string): Promise<Outcome<Installed>> {
  const dest = path.join(root, INSTALLED_PACKS_RELATIVE, id);
  if (await exists(dest)) return refuse(`${dest} already exists and is not pinned; remove it first`);
  const lock = await readPackLock(root);
  if (!lock.ok) return refuse(`the lock is invalid: ${lock.message}`);
  try {
    await copyFiles(dest, staged.files);
    await verifyCopy(dest, staged.digest);
    await writePackLock(root, {
      schema: lock.lock.schema,
      schemaVersion: lock.lock.schemaVersion,
      packs: [...lock.lock.packs, { id, digest: staged.digest }],
    });
  } catch (error) {
    await fs.rm(dest, { recursive: true, force: true });
    return refuse(`install of ${id} rolled back: ${errorText(error)}`);
  }
  return { ok: true, id, digest: staged.digest };
}

async function copyFiles(dest: string, files: readonly PackFile[]): Promise<void> {
  const root = path.resolve(dest) + path.sep;
  for (const file of files) {
    const target = path.join(dest, ...file.path.split('/'));
    // readPackTree names entries from readdir, so no path can escape today. This keeps the copy inside the
    // destination if that ever changes; the caller's rollback handles the throw.
    if (!path.resolve(target).startsWith(root)) throw new Error(`${file.path} resolves outside the install directory`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.bytes, { flag: 'wx' });
  }
}

async function verifyCopy(dest: string, digest: string): Promise<void> {
  const copied = await readPackTree(dest);
  if (!copied.ok) throw new Error(`copy is unreadable: ${copied.refusal}: ${copied.message}`);
  if (copied.digest !== digest) throw new Error('copy does not reproduce the source digest');
}

async function exists(p: string): Promise<boolean> {
  return fs.lstat(p).then(
    () => true,
    () => false,
  );
}

function refuse(message: string): Refusal {
  return { ok: false, message };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
