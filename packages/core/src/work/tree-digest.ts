// packages/core/src/work/tree-digest.ts
//
// Content fingerprint of the working tree for read-only work (UEO-001). The
// stop-hook baseline compares Git status text, which cannot see a second edit
// to a file that was already modified. This hashes the bytes of every tracked
// file and every untracked file Git does not ignore, so that edit shows too.

import { createHash } from 'node:crypto';
import { constants as fsConstants, promises as fs } from 'node:fs';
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
// `kit verify` writes this file after the completion verdict is signed. Only this file: excluding all
// of `.ai-kit/runs/` would let work hide there.
const IMPACT_SNAPSHOT = /^\.ai-kit\/runs\/[^/]+\/code-intelligence\/impact-analysis\.json$/;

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
  return (
    relPath.length > 0 &&
    !RUNTIME_PREFIXES.some((prefix) => relPath.startsWith(prefix)) &&
    !IMPACT_SNAPSHOT.test(relPath)
  );
}

function sha256Of(bytes: Buffer): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/**
 * A file's bytes, or a symlink's target text as Git stores it. A link is never followed: its target may
 * be a FIFO that blocks for ever, and a target inside the repository is listed under its own path.
 */
async function contentDigest(projectRoot: string, relPath: string): Promise<string> {
  // Bytes that are not UTF-8 decode to U+FFFD, which names no file: it would pass for a deleted one.
  if (relPath.includes('\uFFFD')) return 'unreadable:name is not valid UTF-8';
  // The code state hash joins one line per path, so one such name could spell the lines of two other files.
  if (relPath.includes('\n')) return 'unreadable:name contains a newline';
  const file = path.join(projectRoot, relPath);
  try {
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink()) return await linkDigest(file);
    // The commit Git records for a submodule says nothing about edits inside it (ADR-0058).
    if (stat.isDirectory()) return 'unreadable:directory, such as a submodule or nested repository';
    if (!stat.isFile()) return 'unreadable:not a regular file';
    return sha256Of(await fs.readFile(file));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // ENOTDIR: a directory on the path became a file, so the tracked file is gone.
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'deleted' : `unreadable:${code ?? 'error'}`;
  }
}

/** A link is tagged as one, so a file holding its target text differs; a regular-file target's bytes count too. */
async function linkDigest(file: string): Promise<string> {
  const target = await fs.readlink(file, { encoding: 'buffer' });
  let body = Buffer.alloc(0);
  // stat opens nothing, and O_NONBLOCK with fstat keeps a FIFO swapped in afterwards from blocking.
  if ((await fs.stat(file).catch(() => undefined))?.isFile()) {
    const handle = await fs.open(file, fsConstants.O_RDONLY | fsConstants.O_NONBLOCK).catch(() => undefined);
    if (handle) body = await handle.stat().then((s) => (s.isFile() ? handle.readFile() : body)).finally(() => handle.close());
  }
  return sha256Of(Buffer.concat([Buffer.from('link\0'), target, Buffer.from('\0'), body]));
}

/** Paths changed in the working tree relative to HEAD, excluding Kit runtime state. */
export async function changedWorkingTreePaths(projectRoot: string): Promise<Result<readonly string[]>> {
  const tracked = await gitOutput(projectRoot, ['diff', '--name-only', 'HEAD']);
  if (!tracked.ok) return tracked;
  const untracked = await gitOutput(projectRoot, ['ls-files', '-z', '--others', '--exclude-standard']);
  if (!untracked.ok) return untracked;
  const paths = new Set<string>();
  for (const line of tracked.value.split('\n')) {
    const rel = line.trim();
    if (isWorkFile(rel)) paths.add(rel);
  }
  for (const rel of untracked.value.split('\0')) {
    if (isWorkFile(rel)) paths.add(rel);
  }
  return { ok: true, value: [...paths].sort() };
}

/** Fails closed: when Git cannot list the files, there is no digest and the caller must refuse. */
export async function recordTreeDigest(projectRoot: string): Promise<Result<TreeDigest>> {
  const listed = await listFiles(projectRoot);
  if (!listed.ok) return listed;
  const files: [string, string][] = [];
  for (const relPath of listed.value.sort()) {
    const digest = await contentDigest(projectRoot, relPath);
    // Git still lists a tracked file deleted from the working tree; leaving it
    // out is what makes the deletion show as removed rather than changed.
    if (digest !== 'deleted') files.push([relPath, digest]);
  }
  const head = await resolveHeadSha(projectRoot);
  // fromEntries makes own properties; assigning to `{}` would silently drop a file named `__proto__`.
  return { ok: true, value: { head, files: Object.fromEntries(files) } };
}

function changesBetween(before: TreeDigest, after: TreeDigest): TreeChange[] {
  const changes: TreeChange[] = [];
  // Maps: a file named like an Object.prototype member would read as present when it is not.
  const recorded = new Map(Object.entries(before.files));
  const current = new Map(Object.entries(after.files));
  for (const [file, hash] of current) {
    const was = recorded.get(file);
    if (was === undefined) changes.push({ path: file, kind: 'added' });
    else if (was !== hash) changes.push({ path: file, kind: 'changed' });
  }
  for (const file of recorded.keys()) {
    if (!current.has(file)) changes.push({ path: file, kind: 'removed' });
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
  let entries: string[];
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
