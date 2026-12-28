// What an automatic decision may rest on (ADR-0062): files of this repository that are identical to the
// committed base branch. A file written or edited in the change being decided is not evidence for it.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const MAX_BUFFER = 16 * 1024 * 1024;
const REMOTE_BASES = ['refs/remotes/origin/HEAD', 'refs/remotes/origin/main', 'refs/remotes/origin/master'];
const LOCAL_BASES = ['refs/heads/main', 'refs/heads/master'];

export interface EvidenceRef {
  readonly path: string;
  readonly sha256: string;
}

export type EvidenceCheck =
  | { readonly ok: true; readonly refs: readonly EvidenceRef[] }
  | { readonly ok: false; readonly reasons: readonly string[] };

async function git(root: string, args: readonly string[]): Promise<Buffer | null> {
  try {
    const { stdout } = await run('git', [...args], { cwd: root, encoding: 'buffer', maxBuffer: MAX_BUFFER });
    return stdout;
  } catch {
    return null;
  }
}

const hasRef = async (root: string, ref: string): Promise<boolean> =>
  (await git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])) !== null;

/** The remote's default branch where there is a remote, so a local commit cannot move the base. */
async function baseCommit(root: string): Promise<string | null> {
  const remotes = await git(root, ['remote']);
  const candidates = remotes !== null && remotes.toString().trim() !== '' ? REMOTE_BASES : LOCAL_BASES;
  for (const ref of candidates) {
    if (!(await hasRef(root, ref))) continue;
    const base = await git(root, ['merge-base', 'HEAD', ref]);
    return base === null ? null : base.toString().trim();
  }
  return null;
}

/** The file as the base branch has it, or null when it is not there or there is no base. */
export async function readAtBase(projectRoot: string, relPath: string): Promise<Buffer | null> {
  const base = await baseCommit(projectRoot);
  return base === null ? null : git(projectRoot, ['show', `${base}:./${relPath}`]);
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

async function checkSource(root: string, source: string): Promise<EvidenceRef | string> {
  const current = await readInside(root, source);
  if (current === null) return `${source} is not a file of this repository`;
  const committed = await readAtBase(root, source);
  if (committed === null || !committed.equals(current)) {
    return `${source} is new or edited in this change, so it cannot support it`;
  }
  return { path: source, sha256: createHash('sha256').update(current).digest('hex') };
}

export async function checkEvidence(projectRoot: string, sources: readonly string[]): Promise<EvidenceCheck> {
  if (sources.length === 0) return { ok: false, reasons: ['no source was cited'] };
  const checked = await Promise.all(sources.map((source) => checkSource(projectRoot, source)));
  const reasons = checked.filter((entry): entry is string => typeof entry === 'string');
  if (reasons.length > 0) return { ok: false, reasons };
  return { ok: true, refs: checked as EvidenceRef[] };
}
