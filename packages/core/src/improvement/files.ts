// packages/core/src/improvement/files.ts
// File selection for the scanner: tracked files (or files changed since a base), minus ignores.
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const MAX_SCAN_BYTES = 512 * 1024;

// Lockfiles are machine-generated and hash-heavy. The scanner's own test fixtures are ignored.
export const DEFAULT_IGNORES: ReadonlyArray<string> = [
  '**/package-lock.json',
  'pnpm-lock.yaml',
  '**/*.lock',
];

/** Repo-relative paths: tracked files, or files added, changed or renamed since `changedOnly`. */
export async function listFiles(root: string, changedOnly?: string): Promise<string[]> {
  const args = changedOnly
    ? ['diff', '--name-only', '--diff-filter=ACMR', `${changedOnly}...HEAD`]
    : ['ls-files'];
  const { stdout } = await run('git', ['-C', root, ...args], { maxBuffer: 64 * 1024 * 1024 });
  return stdout.split('\n').filter((l) => l.length > 0);
}

/**
 * Globs from an ignore file: one per line, `#` starts a comment. A missing file means no globs.
 * Callers in CI pass the default branch's copy, so a PR cannot hide its own findings.
 */
export async function loadIgnores(file: string): Promise<string[]> {
  try {
    const text = await readFile(file, 'utf8');
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

export function isIgnored(rel: string, globs: ReadonlyArray<string>): boolean {
  return globs.some((g) => path.matchesGlob(rel, g));
}

/** Text content, or null when the file is missing, too large, or binary. */
export async function readScannable(root: string, rel: string): Promise<string | null> {
  const abs = path.join(root, rel);
  let st;
  try {
    st = await stat(abs);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
  if (!st.isFile() || st.size > MAX_SCAN_BYTES) return null;
  const buf = await readFile(abs);
  if (buf.subarray(0, 8000).includes(0)) return null;
  return buf.toString('utf8');
}
