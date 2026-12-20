// packages/core/src/work/tree-digest.ts
//
// Content fingerprint of the working tree for read-only work (UEO-001). The
// stop-hook baseline compares Git status text, which cannot see a second edit
// to a file that was already modified. This hashes the bytes of every tracked
// file and every untracked file Git does not ignore, so that edit shows too.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { runToSettlement } from '../verification/process-run.js';
import { resolveHeadSha } from '../workflows/evidence-binding.js';

const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BYTES = 64 * 1024 * 1024;
// The same exclusions as the review content fingerprint: Kit runtime state
// changes while the Kit runs, so it must never count as a change to the work.
const RUNTIME_PREFIXES = [
  '.ai-kit/state/',
  '.ai-kit/journal/',
  '.ai-kit/reports/',
  '.ai-kit/worktrees/',
];

export interface TreeDigest {
  /** HEAD as a 40-hex SHA, or `UNBORN` or `NO_GIT`. */
  readonly head: string;
  /** Repository-relative path to its content digest, for every listed file present on disk. */
  readonly files: Readonly<Record<string, string>>;
}

export type TreeChangeKind = 'added' | 'removed' | 'changed';

export interface TreeChange {
  readonly path: string;
  readonly kind: TreeChangeKind;
}

export interface TreeDiff {
  readonly headChanged: boolean;
  readonly changes: readonly TreeChange[];
}

async function listFiles(projectRoot: string): Promise<Result<string[]>> {
  const args = ['-C', projectRoot, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const run = await runToSettlement('git', args, projectRoot, GIT_TIMEOUT_MS, GIT_MAX_BYTES);
  if (run.spawnError === undefined && run.exitCode === 0 && !run.timedOut && !run.truncated) {
    return { ok: true, value: [...new Set(run.stdout.split('\0'))].filter(isWorkFile) };
  }
  const reason =
    run.spawnError ??
    (run.timedOut ? 'timed out' : run.truncated ? 'output truncated' : run.stderr.trim());
  return { ok: false, error: Errors.contractInvalid(`git ls-files failed: ${reason}`) };
}

function isWorkFile(relPath: string): boolean {
  return relPath.length > 0 && !RUNTIME_PREFIXES.some((prefix) => relPath.startsWith(prefix));
}

async function contentDigest(projectRoot: string, relPath: string): Promise<string> {
  try {
    const bytes = await fs.readFile(path.join(projectRoot, relPath));
    return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === 'ENOENT' ? 'deleted' : `unreadable:${code ?? 'error'}`;
  }
}

/** Fails closed: when Git cannot list the files, there is no digest and the caller must refuse. */
export async function recordTreeDigest(projectRoot: string): Promise<Result<TreeDigest>> {
  const listed = await listFiles(projectRoot);
  if (!listed.ok) return listed;
  const files: Record<string, string> = {};
  for (const relPath of listed.value.sort()) {
    const digest = await contentDigest(projectRoot, relPath);
    // Git still lists a tracked file deleted from the working tree; leaving it
    // out is what makes the deletion show as removed rather than changed.
    if (digest !== 'deleted') files[relPath] = digest;
  }
  return { ok: true, value: { head: await resolveHeadSha(projectRoot), files } };
}

function changesBetween(before: TreeDigest, after: TreeDigest): TreeChange[] {
  const changes: TreeChange[] = [];
  for (const [file, hash] of Object.entries(after.files)) {
    const was = before.files[file];
    if (was === undefined) changes.push({ path: file, kind: 'added' });
    else if (was !== hash) changes.push({ path: file, kind: 'changed' });
  }
  for (const file of Object.keys(before.files)) {
    if (after.files[file] === undefined) changes.push({ path: file, kind: 'removed' });
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

export function diffTreeDigests(before: TreeDigest, after: TreeDigest): TreeDiff {
  return { headChanged: before.head !== after.head, changes: changesBetween(before, after) };
}
