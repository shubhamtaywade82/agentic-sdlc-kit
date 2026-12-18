// packages/core/src/packs/installed.ts
//
// Installed packs: the project-local copies under `.ai-kit/packs/<id>/` and the lock that pins each copy's digest.
// A file is never trusted for existing. A pack loads only when its current bytes digest to the value its lock
// entry pins. A lock that does not parse loads nothing (fail closed). A directory the lock does not name is
// refused as unlocked. This proves the installed bytes match the lock. It does not prove who wrote the lock: an
// agent that can write `.ai-kit/` can rewrite both. That gap is control-plane isolation, recorded as deferred.

import { randomUUID } from 'node:crypto';
import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';
import {
  PACK_LOCK_SCHEMA,
  PackLockSchema,
  type PackLock,
  type PackLockEntry,
} from '@agentic-sdlc-kit/contracts';
import { MAX_MANIFEST_BYTES } from './read-pack-dir.js';
import type { PackDiagnostic, PackSource } from './pack-model.js';
import { readPackTree, type PackTreeRead } from './tree-digest.js';

export const PACK_LOCK_RELATIVE = path.join('.ai-kit', 'packs.lock.json');
export const INSTALLED_PACKS_RELATIVE = path.join('.ai-kit', 'packs');
const MANIFEST_FILE = 'pack.yml';

export type PackLockRead =
  | { readonly ok: true; readonly lock: PackLock }
  | { readonly ok: false; readonly message: string };

export type InstalledState = 'verified' | 'modified' | 'missing';

export interface InstalledEntry {
  readonly id: string;
  readonly digest: string;
  readonly state: InstalledState;
  /** The digest the bytes on disk produce, when they were readable and differ from the pin. */
  readonly observedDigest?: string;
}

export interface InstalledPacksRead {
  readonly entries: readonly InstalledEntry[];
  /** Manifests of verified packs only, ready for the pack-set loader. */
  readonly sources: readonly PackSource[];
  readonly diagnostics: readonly PackDiagnostic[];
}

interface Checked {
  readonly entry: InstalledEntry;
  readonly source?: PackSource;
  readonly diagnostic?: PackDiagnostic;
}

const EMPTY_LOCK: PackLock = { schema: PACK_LOCK_SCHEMA, schemaVersion: 1, packs: [] };

export async function readPackLock(root: string): Promise<PackLockRead> {
  const file = path.join(root, PACK_LOCK_RELATIVE);
  const text = await readLockText(file);
  if (text === undefined) return { ok: true, lock: EMPTY_LOCK };
  if (typeof text !== 'string') return { ok: false, message: text.message };
  return parseLock(text);
}

export async function writePackLock(root: string, lock: PackLock): Promise<void> {
  const valid = PackLockSchema.parse(lock);
  const file = path.join(root, PACK_LOCK_RELATIVE);
  const sorted: PackLock = {
    schema: PACK_LOCK_SCHEMA,
    schemaVersion: valid.schemaVersion,
    packs: [...valid.packs].sort((a, b) => compareText(a.id, b.id)),
  };
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Per-write name: two writes in one process must not share a temp file, or the second rename finds nothing.
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(sorted, null, 2)}\n`);
  await fs.rename(temp, file);
}

export async function readInstalledPacks(root: string): Promise<InstalledPacksRead> {
  const lock = await readPackLock(root);
  if (!lock.ok) {
    const source = path.join(root, PACK_LOCK_RELATIVE);
    return {
      entries: [],
      sources: [],
      diagnostics: [{ source, refusal: 'lock-invalid', message: lock.message }],
    };
  }
  const checked = await Promise.all(lock.lock.packs.map((pin) => verifyPin(root, pin)));
  const unlocked = await unlockedDirectories(root, lock.lock.packs);
  return {
    entries: checked.map((c) => c.entry),
    sources: checked.flatMap((c) => (c.source === undefined ? [] : [c.source])),
    diagnostics: [
      ...checked.flatMap((c) => (c.diagnostic === undefined ? [] : [c.diagnostic])),
      ...unlocked,
    ],
  };
}

/** Reads the lock text. Undefined means absent (an empty lock); a string is text; an Error means unreadable. */
async function readLockText(file: string): Promise<string | undefined | Error> {
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch (error) {
    if (isNotFound(error)) return undefined;
    return asError(error);
  }
  if (stat.isSymbolicLink()) {
    return new Error(`${path.basename(file)} is a symbolic link and was not followed`);
  }
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    return asError(error);
  }
}

function parseLock(text: string): PackLockRead {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, message: `lock is not JSON: ${errorText(error)}` };
  }
  const parsed = PackLockSchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    return { ok: false, message };
  }
  return { ok: true, lock: parsed.data };
}

async function verifyPin(root: string, pin: PackLockEntry): Promise<Checked> {
  const dir = path.join(root, INSTALLED_PACKS_RELATIVE, pin.id);
  const tree = await readPackTree(dir);
  if (!tree.ok) return unreadableCheck(dir, pin, tree);
  if (tree.digest !== pin.digest) {
    const message = `bytes digest to ${tree.digest}, but the lock pins ${pin.digest}`;
    const diagnostic = { source: dir, refusal: 'digest-mismatch' as const, message };
    return refusedCheck(pin, 'modified', diagnostic, tree.digest);
  }
  return manifestCheck(dir, pin, tree);
}

function unreadableCheck(
  dir: string,
  pin: PackLockEntry,
  tree: Extract<PackTreeRead, { ok: false }>,
): Checked {
  if (tree.refusal === 'unreadable') {
    const diagnostic = { source: dir, refusal: 'pack-missing' as const, message: tree.message };
    return { entry: { id: pin.id, digest: pin.digest, state: 'missing' }, diagnostic };
  }
  const diagnostic = { source: tree.path, refusal: tree.refusal, message: tree.message };
  return refusedCheck(pin, 'modified', diagnostic);
}

function manifestCheck(dir: string, pin: PackLockEntry, tree: Extract<PackTreeRead, { ok: true }>): Checked {
  const manifest = tree.files.find((f) => f.path === MANIFEST_FILE);
  if (manifest === undefined) {
    const message = `${MANIFEST_FILE} is absent from the pinned pack`;
    return refusedCheck(pin, 'modified', { source: dir, refusal: 'pack-missing', message });
  }
  if (manifest.bytes.length > MAX_MANIFEST_BYTES) {
    const message = `${MANIFEST_FILE} exceeds ${MAX_MANIFEST_BYTES} bytes`;
    return refusedCheck(pin, 'modified', { source: dir, refusal: 'unreadable', message });
  }
  const source = path.join(dir, MANIFEST_FILE);
  return {
    entry: { id: pin.id, digest: pin.digest, state: 'verified' },
    source: { dirName: pin.id, source, text: manifest.bytes.toString('utf8') },
  };
}

function refusedCheck(
  pin: PackLockEntry,
  state: InstalledState,
  diagnostic: PackDiagnostic,
  observedDigest?: string,
): Checked {
  const entry: InstalledEntry =
    observedDigest === undefined
      ? { id: pin.id, digest: pin.digest, state }
      : { id: pin.id, digest: pin.digest, state, observedDigest };
  return { entry, diagnostic };
}

async function unlockedDirectories(
  root: string,
  pins: readonly PackLockEntry[],
): Promise<PackDiagnostic[]> {
  const base = path.join(root, INSTALLED_PACKS_RELATIVE);
  let entries: Dirent[];
  try {
    entries = await fs.readdir(base, { withFileTypes: true });
  } catch (error) {
    if (isNotFound(error)) return [];
    return [{ source: base, refusal: 'unreadable', message: errorText(error) }];
  }
  const pinned = new Set(pins.map((p) => p.id));
  return entries
    .filter((e) => !pinned.has(e.name))
    .sort((a, b) => compareText(a.name, b.name))
    .map((e) => unlockedDiagnostic(base, e));
}

/**
 * Every unpinned entry is reported, so nothing in the installed tree goes unseen. Only a directory or symlink can
 * be a pack; a plain file is named as not a pack and loads nothing.
 */
function unlockedDiagnostic(base: string, entry: Dirent): PackDiagnostic {
  const source = path.join(base, entry.name);
  const message =
    entry.isDirectory() || entry.isSymbolicLink()
      ? `"${entry.name}" is in ${INSTALLED_PACKS_RELATIVE} but ${PACK_LOCK_RELATIVE} does not pin it`
      : `"${entry.name}" is in ${INSTALLED_PACKS_RELATIVE} but is not a directory; a pack is a directory`;
  return { source, refusal: 'unlocked-pack', message };
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ENOENT';
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
