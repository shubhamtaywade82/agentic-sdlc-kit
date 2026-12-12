// packages/core/src/workflows/review/content-fingerprint.ts
//
// Content fingerprint of a review: a digest over the working-tree bytes of every file that differs
// from the revision the review pinned. It covers tracked changes (staged or not) and untracked files.
// Editing, adding or deleting a reviewed file after collection changes it, so a verdict can only
// stand for the content that was actually reviewed. A commit does not change it: the bytes are the
// same. Kit runtime state is excluded, because the review itself writes under it.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { runToSettlement } from '../../verification/process-run.js';

const RUNTIME_PREFIXES = ['.ai-kit/state/', '.ai-kit/journal/', '.ai-kit/reports/', '.ai-kit/worktrees/'];
const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BYTES = 32 * 1024 * 1024;

async function git(root: string, args: readonly string[]): Promise<Result<string>> {
  const res = await runToSettlement('git', ['-C', root, ...args], root, GIT_TIMEOUT_MS, GIT_MAX_BYTES);
  if (res.spawnError !== undefined || res.exitCode !== 0 || res.timedOut || res.truncated) {
    const reason = res.spawnError ?? (res.timedOut ? 'timed out' : res.truncated ? 'output truncated' : res.stderr.trim());
    return { ok: false, error: Errors.contractInvalid(`git ${args[0] ?? ''} failed: ${reason}`) };
  }
  return { ok: true, value: res.stdout };
}

function isReviewable(filePath: string): boolean {
  return !RUNTIME_PREFIXES.some((prefix) => filePath.startsWith(prefix));
}

async function contentDigest(root: string, relPath: string): Promise<string> {
  try {
    const bytes = await fs.readFile(path.join(root, relPath));
    return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === 'ENOENT' ? 'deleted' : `unreadable:${code ?? 'error'}`;
  }
}

/**
 * Digest of the reviewed content relative to `pinnedRevision`. Fails closed: when git cannot
 * produce a complete file list (unknown revision, timeout, truncated output), there is no
 * fingerprint and the caller must refuse.
 */
export async function computeReviewContentFingerprint(
  projectRoot: string,
  pinnedRevision: string,
): Promise<Result<string>> {
  const tracked = await git(projectRoot, ['diff', '--name-only', '-z', pinnedRevision, '--']);
  if (!tracked.ok) return tracked;
  const untracked = await git(projectRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
  if (!untracked.ok) return untracked;
  const paths = [...new Set([...tracked.value.split('\0'), ...untracked.value.split('\0')])]
    .filter((p) => p.length > 0 && isReviewable(p))
    .sort();
  const hash = createHash('sha256');
  hash.update(`revision\0${pinnedRevision}\n`);
  for (const relPath of paths) {
    hash.update(`${relPath}\0${await contentDigest(projectRoot, relPath)}\n`);
  }
  return { ok: true, value: hash.digest('hex') };
}
