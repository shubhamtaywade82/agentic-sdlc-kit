// packages/core/src/packs/tree-digest.ts
//
// Reads one pack directory into memory and digests it. The digest covers each regular file's relative posix
// path and its bytes, so a rename, an added or removed file, or a one-byte edit each change it. It is computed
// over the bytes this call read, so a caller that writes those same bytes elsewhere cannot be fooled by a file
// that changed between the digest and the copy. A symbolic link anywhere in the tree is refused and never
// followed. Bounds are checked before a file is read. Empty directories and mode bits are not digested.

import { createHash } from 'node:crypto';
import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';

export const MAX_PACK_FILES = 256;
export const MAX_PACK_FILE_BYTES = 1024 * 1024;
export const MAX_PACK_TOTAL_BYTES = 4 * 1024 * 1024;

export interface PackFile {
  /** Posix path relative to the pack root. */
  readonly path: string;
  readonly bytes: Buffer;
}

export type PackTreeRefusal = 'not-a-directory' | 'unreadable' | 'symlink' | 'too-large';

export type PackTreeRead =
  | { readonly ok: true; readonly files: readonly PackFile[]; readonly digest: string }
  | {
      readonly ok: false;
      readonly refusal: PackTreeRefusal;
      readonly path: string;
      readonly message: string;
    };

interface Failure {
  readonly refusal: PackTreeRefusal;
  readonly path: string;
  readonly message: string;
}

interface Budget {
  files: number;
  bytes: number;
}

export async function readPackTree(dir: string): Promise<PackTreeRead> {
  const rootFailure = await checkRoot(dir);
  if (rootFailure !== undefined) return { ok: false, ...rootFailure };
  const files: PackFile[] = [];
  const failure = await collect(dir, '', files, { files: 0, bytes: 0 });
  if (failure !== undefined) return { ok: false, ...failure };
  return { ok: true, files, digest: digestPackFiles(files) };
}

/** SHA-256 over the sorted (path, length, bytes) records. Length-prefixing removes every boundary ambiguity. */
export function digestPackFiles(files: readonly PackFile[]): string {
  const hash = createHash('sha256');
  for (const file of [...files].sort((a, b) => compareText(a.path, b.path))) {
    hash.update(`${file.path}\0${file.bytes.length}\0`);
    hash.update(file.bytes);
    hash.update('\0');
  }
  return hash.digest('hex');
}

async function checkRoot(dir: string): Promise<Failure | undefined> {
  let stat;
  try {
    stat = await fs.lstat(dir);
  } catch (error) {
    return { refusal: 'unreadable', path: dir, message: errorText(error) };
  }
  if (stat.isSymbolicLink()) {
    return { refusal: 'symlink', path: dir, message: 'pack directory is a symbolic link' };
  }
  if (!stat.isDirectory()) {
    return { refusal: 'not-a-directory', path: dir, message: 'pack path is not a directory' };
  }
  return undefined;
}

async function collect(
  dir: string,
  prefix: string,
  out: PackFile[],
  budget: Budget,
): Promise<Failure | undefined> {
  const entries = await listEntries(dir);
  if (!Array.isArray(entries)) return entries;
  for (const entry of entries) {
    const failure = await collectEntry(dir, prefix, entry, out, budget);
    if (failure !== undefined) return failure;
  }
  return undefined;
}

async function listEntries(dir: string): Promise<Dirent[] | Failure> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return [...entries].sort((a, b) => compareText(a.name, b.name));
  } catch (error) {
    return { refusal: 'unreadable', path: dir, message: errorText(error) };
  }
}

async function collectEntry(
  dir: string,
  prefix: string,
  entry: Dirent,
  out: PackFile[],
  budget: Budget,
): Promise<Failure | undefined> {
  const full = path.join(dir, entry.name);
  const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
  if (entry.isSymbolicLink()) {
    return { refusal: 'symlink', path: full, message: 'symbolic link inside a pack was not followed' };
  }
  if (entry.isDirectory()) return collect(full, rel, out, budget);
  if (!entry.isFile()) {
    return { refusal: 'unreadable', path: full, message: 'not a regular file or directory' };
  }
  return readFileInto(full, rel, out, budget);
}

async function readFileInto(
  full: string,
  rel: string,
  out: PackFile[],
  budget: Budget,
): Promise<Failure | undefined> {
  budget.files += 1;
  if (budget.files > MAX_PACK_FILES) {
    return { refusal: 'too-large', path: full, message: `pack has more than ${MAX_PACK_FILES} files` };
  }
  let size: number;
  try {
    size = (await fs.lstat(full)).size;
  } catch (error) {
    return { refusal: 'unreadable', path: full, message: errorText(error) };
  }
  if (size > MAX_PACK_FILE_BYTES) {
    return { refusal: 'too-large', path: full, message: `${rel} exceeds ${MAX_PACK_FILE_BYTES} bytes` };
  }
  let bytes: Buffer;
  try {
    bytes = await fs.readFile(full);
  } catch (error) {
    return { refusal: 'unreadable', path: full, message: errorText(error) };
  }
  if (bytes.length > MAX_PACK_FILE_BYTES) {
    return { refusal: 'too-large', path: full, message: `${rel} grew past ${MAX_PACK_FILE_BYTES} bytes` };
  }
  budget.bytes += bytes.length;
  if (budget.bytes > MAX_PACK_TOTAL_BYTES) {
    return { refusal: 'too-large', path: full, message: `pack exceeds ${MAX_PACK_TOTAL_BYTES} bytes` };
  }
  out.push({ path: rel, bytes });
  return undefined;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
