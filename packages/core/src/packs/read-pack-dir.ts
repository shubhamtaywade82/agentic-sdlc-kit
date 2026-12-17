// packages/core/src/packs/read-pack-dir.ts
//
// Reads a directory of packs, one pack per subdirectory, into the PackSource values the pure loader
// takes. Entries are never followed. A symlinked pack directory or manifest is reported and skipped, so
// a pack cannot point the loader at files outside the tree it was given. Each manifest goes through the
// shared bounded reader, so an oversized file is refused before anything parses it. Nothing is dropped
// silently: an entry that cannot be read is a diagnostic, and so is a missing root.

import { promises as fs, type Dirent, type Stats } from 'node:fs';
import path from 'node:path';
import { readBoundedText } from './evidence.js';
import {
  loadPackSet,
  type PackDiagnostic,
  type PackRefusal,
  type PackSetResult,
  type PackSource,
} from './load.js';

export const MAX_MANIFEST_BYTES = 64 * 1024;
const MANIFEST_FILE = 'pack.yml';

export interface PackDirectoryRead {
  readonly sources: readonly PackSource[];
  readonly diagnostics: readonly PackDiagnostic[];
}

type EntryRead =
  | { readonly kind: 'source'; readonly source: PackSource }
  | { readonly kind: 'diagnostic'; readonly diagnostic: PackDiagnostic }
  | { readonly kind: 'skip' };

const SKIP: EntryRead = { kind: 'skip' };

export async function loadPackDirectory(root: string, kitVersion: string): Promise<PackSetResult> {
  const read = await readPackDirectory(root);
  const loaded = loadPackSet(read.sources, kitVersion);
  return { packs: loaded.packs, diagnostics: [...read.diagnostics, ...loaded.diagnostics] };
}

export async function readPackDirectory(root: string): Promise<PackDirectoryRead> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch (error) {
    return { sources: [], diagnostics: [diagnostic(root, 'unreadable', errorText(error))] };
  }
  const sources: PackSource[] = [];
  const diagnostics: PackDiagnostic[] = [];
  for (const entry of [...entries].sort((a, b) => compareText(a.name, b.name))) {
    const read = await readEntry(root, entry);
    if (read.kind === 'source') sources.push(read.source);
    if (read.kind === 'diagnostic') diagnostics.push(read.diagnostic);
  }
  return { sources, diagnostics };
}

async function readEntry(root: string, entry: Dirent): Promise<EntryRead> {
  const dir = path.join(root, entry.name);
  if (entry.isSymbolicLink()) {
    return refused(dir, 'symlink', 'pack directory is a symbolic link and was not followed');
  }
  if (!entry.isDirectory()) return SKIP;
  return readManifest(entry.name, dir);
}

async function readManifest(dirName: string, dir: string): Promise<EntryRead> {
  const manifestPath = path.join(dir, MANIFEST_FILE);
  let stat: Stats;
  try {
    stat = await fs.lstat(manifestPath);
  } catch (error) {
    return refused(manifestPath, 'unreadable', errorText(error));
  }
  if (stat.isSymbolicLink()) {
    return refused(
      manifestPath,
      'symlink',
      `${MANIFEST_FILE} is a symbolic link and was not followed`,
    );
  }
  const text = await readBoundedText(manifestPath, MAX_MANIFEST_BYTES);
  if (text === undefined) {
    const message = `${MANIFEST_FILE} is not a regular file of at most ${MAX_MANIFEST_BYTES} bytes`;
    return refused(manifestPath, 'unreadable', message);
  }
  // Optional profile.json beside pack.yml (CT-05 ProfilePack). Missing is fine.
  const profilePath = path.join(dir, 'profile.json');
  let profileText: string | undefined;
  let profileSource: string | undefined;
  try {
    const pstat = await fs.lstat(profilePath);
    if (!pstat.isSymbolicLink() && pstat.isFile()) {
      const pt = await readBoundedText(profilePath, MAX_MANIFEST_BYTES);
      if (pt !== undefined) {
        profileText = pt;
        profileSource = profilePath;
      }
    }
  } catch (error) {
    // A missing profile.json is fine; any other read failure is surfaced.
    if ((error as { code?: string }).code !== 'ENOENT') {
      return refused(profilePath, 'unreadable', errorText(error));
    }
  }
  return {
    kind: 'source',
    source: { dirName, source: manifestPath, text, profileText, profileSource },
  };
}

function refused(source: string, refusal: PackRefusal, message: string): EntryRead {
  return { kind: 'diagnostic', diagnostic: diagnostic(source, refusal, message) };
}

function diagnostic(source: string, refusal: PackRefusal, message: string): PackDiagnostic {
  return { source, refusal, message };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
