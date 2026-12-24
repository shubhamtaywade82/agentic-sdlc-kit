// packages/core/src/verification/stop-gate/tree-state.ts
//
// What a working tree holds, by content: HEAD, every changed or untracked path
// from `git status`, and a hash of what each of those paths contains now.
// `git status` alone names the files that differ, not what is in them, so a
// second edit to an already-modified file would leave it unchanged. Ignored
// files are not part of the tree. Nothing is written to the repository.
//
// Any read failure throws: the caller turns that into "no fingerprint".

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs, type Stats } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const GIT_OUTPUT_CAP = 64 * 1024 * 1024;

interface StatusEntry {
  readonly code: string;
  readonly file: string;
  /** The source path of a rename or copy; empty otherwise. */
  readonly from: string;
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execFileAsync('git', args, { cwd, maxBuffer: GIT_OUTPUT_CAP })).stdout;
}

/** `git status --porcelain -z`: NUL-separated, a rename's source follows as its own field. */
function parseStatus(stdout: string): StatusEntry[] {
  const fields = stdout.split('\0');
  const entries: StatusEntry[] = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i]!;
    if (field === '') continue;
    const code = field.slice(0, 2);
    const from = /[RC]/.test(code) ? (fields[++i] ?? '') : '';
    entries.push({ code, file: field.slice(3), from });
  }
  return entries;
}

async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

async function statOrNull(file: string): Promise<Stats | null> {
  try {
    return await fs.lstat(file);
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return null;
    throw cause;
  }
}

/** One path's current content. A directory is a submodule or nested repository. */
async function contentState(file: string): Promise<string> {
  const stat = await statOrNull(file);
  if (stat === null) return 'gone';
  if (stat.isSymbolicLink()) return `link:${await fs.readlink(file)}`;
  if (stat.isDirectory()) return `repo:${await nestedState(file)}`;
  // A socket or FIFO would block the read, so it makes the tree unreadable.
  if (!stat.isFile()) throw new Error(`not a regular file: ${file}`);
  return `${stat.mode}:${await hashFile(file)}`;
}

/** A directory that is not its own repository would resolve to the parent and never end. */
async function nestedState(dir: string): Promise<string> {
  const top = (await git(dir, 'rev-parse', '--show-toplevel')).trim();
  if (top !== (await fs.realpath(dir))) throw new Error(`cannot read ${dir}`);
  return treeState(dir);
}

function isUnder(file: string, prefix: string | null): boolean {
  return prefix !== null && (file === prefix || file.startsWith(`${prefix}/`));
}

/**
 * The content state of the repository that holds `dir`. `excluded` is a
 * repository-relative prefix that does not count (the kit's own state root).
 */
export async function treeState(dir: string, excluded: string | null = null): Promise<string> {
  const top = (await git(dir, 'rev-parse', '--show-toplevel')).trim();
  const head = (await git(dir, 'rev-parse', 'HEAD')).trim();
  const entries = parseStatus(await git(dir, 'status', '--porcelain', '-z', '-uall'));
  const parts = [head];
  for (const entry of entries) {
    if (isUnder(entry.file, excluded)) continue;
    const content = await contentState(path.join(top, entry.file));
    parts.push(entry.code, entry.from, entry.file, content);
  }
  return parts.join('\0');
}
