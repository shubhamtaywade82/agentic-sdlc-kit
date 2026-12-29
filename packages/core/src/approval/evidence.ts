// What an automatic decision may rest on (ADR-0062): files of this repository that are identical to the
// base branch of the pinned remote. A file written or edited in the change being decided is not evidence
// for it.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { withBase, type ReadBase } from './base-snapshot.js';

export interface EvidenceRef {
  readonly path: string;
  readonly sha256: string;
}

export type EvidenceCheck =
  | { readonly ok: true; readonly refs: readonly EvidenceRef[] }
  | { readonly ok: false; readonly reasons: readonly string[] };

/** The file as the base branch has it, or null when it is not there or the branch cannot be read. */
export async function readAtBase(projectRoot: string, relPath: string): Promise<Buffer | null> {
  return withBase(projectRoot, async (read) => (read === null ? null : read(relPath)));
}

/** The bytes of a regular file inside the repository, or null. */
async function readInside(root: string, relPath: string): Promise<Buffer | null> {
  if (path.isAbsolute(relPath) || relPath.split(/[\\/]/).includes('..')) return null;
  try {
    const realRoot = await fs.realpath(root);
    const real = await fs.realpath(path.join(realRoot, relPath));
    if (!real.startsWith(`${realRoot}${path.sep}`) || !(await fs.stat(real)).isFile()) return null;
    return await fs.readFile(real);
  } catch {
    return null;
  }
}

async function checkSource(root: string, source: string, read: ReadBase): Promise<EvidenceRef | string> {
  const current = await readInside(root, source);
  if (current === null) return `${source} is not a file of this repository`;
  const committed = await read(source);
  if (committed === null || !committed.equals(current)) {
    return `${source} differs from the base branch (new, edited or out of date), so it cannot support this`;
  }
  return { path: source, sha256: createHash('sha256').update(current).digest('hex') };
}

async function checkAll(root: string, sources: readonly string[], read: ReadBase): Promise<EvidenceCheck> {
  const checked = await Promise.all(sources.map((source) => checkSource(root, source, read)));
  const reasons = checked.filter((entry): entry is string => typeof entry === 'string');
  if (reasons.length > 0) return { ok: false, reasons };
  return { ok: true, refs: checked as EvidenceRef[] };
}

export async function checkEvidence(projectRoot: string, sources: readonly string[]): Promise<EvidenceCheck> {
  if (sources.length === 0) return { ok: false, reasons: ['no source was cited'] };
  return withBase(projectRoot, async (read) =>
    read === null
      ? { ok: false, reasons: ['the base branch could not be read from its pinned remote'] }
      : checkAll(projectRoot, sources, read),
  );
}
