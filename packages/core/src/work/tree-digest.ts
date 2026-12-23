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

export type WorkingTreeArea = 'staged' | 'unstaged' | 'untracked';

/** One existing developer change: where it is (index, working tree or untracked) and Git's status letter. */
export type WorkingTreeClassification = 'relevant' | 'unrelated' | 'uncertain' | 'generated';

export interface WorkingTreeChange {
  readonly path: string;
  readonly area: WorkingTreeArea;
  /** Git's status letter (M, A, D, T, ...); `?` for an untracked file. */
  readonly status: string;
  /** Conservative ownership classification of the existing change; absent in older baselines. */
  readonly classification?: WorkingTreeClassification;
}

export interface WorkingTreeState {
  /** The current branch, or `HEAD` when detached. */
  readonly branch: string;
  readonly changes: readonly WorkingTreeChange[];
  /** The staged and unstaged patch text, so existing developer diffs are recorded, not just listed. */
  readonly diffs: { readonly staged: string; readonly unstaged: string };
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

/** Paths changed in the working tree relative to HEAD, excluding Kit runtime state. */
export async function changedWorkingTreePaths(projectRoot: string): Promise<Result<readonly string[]>> {
  const tracked = await runToSettlement(
    'git',
    ['-C', projectRoot, 'diff', '--name-only', 'HEAD'],
    projectRoot,
    GIT_TIMEOUT_MS,
    GIT_MAX_BYTES,
  );
  if (tracked.spawnError !== undefined || tracked.exitCode !== 0 || tracked.timedOut || tracked.truncated) {
    const reason =
      tracked.spawnError ??
      (tracked.timedOut ? 'timed out' : tracked.truncated ? 'output truncated' : tracked.stderr.trim());
    return { ok: false, error: Errors.contractInvalid(`git diff failed: ${reason}`) };
  }
  const untracked = await runToSettlement(
    'git',
    ['-C', projectRoot, 'ls-files', '-z', '--others', '--exclude-standard'],
    projectRoot,
    GIT_TIMEOUT_MS,
    GIT_MAX_BYTES,
  );
  if (untracked.spawnError !== undefined || untracked.exitCode !== 0 || untracked.timedOut || untracked.truncated) {
    const reason =
      untracked.spawnError ??
      (untracked.timedOut ? 'timed out' : untracked.truncated ? 'output truncated' : untracked.stderr.trim());
    return { ok: false, error: Errors.contractInvalid(`git ls-files failed: ${reason}`) };
  }
  const paths = new Set<string>();
  for (const line of tracked.stdout.split('\n')) {
    const rel = line.trim();
    if (rel.length > 0 && !RUNTIME_PREFIXES.some((prefix) => rel.startsWith(prefix))) paths.add(rel);
  }
  for (const rel of untracked.stdout.split('\0')) {
    if (rel.length > 0 && !RUNTIME_PREFIXES.some((prefix) => rel.startsWith(prefix))) paths.add(rel);
  }
  return { ok: true, value: [...paths].sort() };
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

async function gitOutput(projectRoot: string, args: readonly string[]): Promise<Result<string>> {
  const run = await runToSettlement(
    'git',
    ['-C', projectRoot, ...args],
    projectRoot,
    GIT_TIMEOUT_MS,
    GIT_MAX_BYTES,
  );
  if (run.spawnError === undefined && run.exitCode === 0 && !run.timedOut && !run.truncated) {
    return { ok: true, value: run.stdout };
  }
  const reason =
    run.spawnError ??
    (run.timedOut ? 'timed out' : run.truncated ? 'output truncated' : run.stderr.trim());
  return { ok: false, error: Errors.contractInvalid(`git ${args[0]} failed: ${reason}`) };
}

async function gitTokens(projectRoot: string, args: readonly string[]): Promise<Result<string[]>> {
  const out = await gitOutput(projectRoot, args);
  return out.ok
    ? { ok: true, value: out.value.split('\0').filter((token) => token.length > 0) }
    : out;
}

/** `git diff --name-status -z` prints a status letter and a path as alternating NUL-separated tokens. */
function namedChanges(tokens: readonly string[], area: 'staged' | 'unstaged'): WorkingTreeChange[] {
  const changes: WorkingTreeChange[] = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    if (isWorkFile(tokens[i + 1]!)) {
      changes.push({ path: tokens[i + 1]!, area, status: tokens[i]! });
    }
  }
  return changes;
}

function sortedChanges(
  staged: readonly string[],
  unstaged: readonly string[],
  untracked: readonly string[],
): WorkingTreeChange[] {
  return [
    ...namedChanges(staged, 'staged'),
    ...namedChanges(unstaged, 'unstaged'),
    ...untracked.filter(isWorkFile).map((path) => ({ path, area: 'untracked' as const, status: '?' })),
  ].sort((a, b) => (a.path === b.path ? a.area.localeCompare(b.area) : a.path < b.path ? -1 : 1));
}

/**
 * The existing changes a read-only baseline must preserve: the branch, the staged and
 * unstaged diffs (patch text and changed paths) and the untracked files.
 * Fails closed: when Git cannot answer, there is no record and the caller must refuse.
 */
async function relevantFilesFromPlans(projectRoot: string): Promise<Set<string>> {
  const relevant = new Set<string>();
  const plansDir = path.join(projectRoot, 'docs', 'plans');
  let entries: string[] = [];
  try {
    const dirs = await fs.readdir(plansDir, { withFileTypes: true });
    entries = dirs.filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return relevant;
  }
  for (const dir of entries) {
    try {
      const raw = await fs.readFile(path.join(plansDir, dir, 'plan.json'), 'utf8');
      const plan = JSON.parse(raw) as { tasks?: { likelyFiles?: string[] }[] };
      for (const task of plan.tasks ?? []) for (const file of task.likelyFiles ?? []) relevant.add(file);
    } catch {
      // Missing or unreadable plan: no relevance signal from it.
    }
  }
  return relevant;
}

function classifyChange(change: Omit<WorkingTreeChange, 'classification'>, relevant: ReadonlySet<string>): WorkingTreeClassification {
  if (
    change.path.startsWith('.ai-kit/') ||
    change.path.startsWith('docs/plans/') ||
    change.path.startsWith('docs/specifications/')
  ) {
    return 'generated';
  }
  if (relevant.has(change.path)) return 'relevant';
  if (change.status === '?') return 'uncertain';
  return 'unrelated';
}

export async function recordWorkingTreeState(projectRoot: string): Promise<Result<WorkingTreeState>> {
  const branch = await gitTokens(projectRoot, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branch.ok) return branch;
  const staged = await gitTokens(projectRoot, ['diff', '--name-status', '-z', '--no-renames', '--cached']);
  if (!staged.ok) return staged;
  const unstaged = await gitTokens(projectRoot, ['diff', '--name-status', '-z', '--no-renames']);
  if (!unstaged.ok) return unstaged;
  const untracked = await gitTokens(projectRoot, ['ls-files', '-z', '--others', '--exclude-standard']);
  if (!untracked.ok) return untracked;
  const stagedDiff = await gitOutput(projectRoot, ['diff', '--no-ext-diff', '--no-color', '--no-renames', '--cached']);
  if (!stagedDiff.ok) return stagedDiff;
  const unstagedDiff = await gitOutput(projectRoot, ['diff', '--no-ext-diff', '--no-color', '--no-renames']);
  if (!unstagedDiff.ok) return unstagedDiff;
  const relevant = await relevantFilesFromPlans(projectRoot);
  const changes = sortedChanges(staged.value, unstaged.value, untracked.value).map((change) => ({
    ...change,
    classification: classifyChange(change, relevant),
  }));
  return {
    ok: true,
    value: {
      branch: branch.value[0]?.trim() || 'HEAD',
      changes,
      diffs: { staged: stagedDiff.value, unstaged: unstagedDiff.value },
    },
  };
}
