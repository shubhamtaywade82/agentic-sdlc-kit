// packages/cli/src/commands/doctor-hygiene.ts
//
// Repository hygiene for `kit doctor` (phase 2, P2.4). Reports machinery state that sits inside the
// repository and that git would see. Attached paths are hidden through .git/info/exclude, so "not ignored"
// is the decisive test. This check only reports and suggests `kit attach global`. It never writes: no
// .gitignore edits, and attaching stays an explicit command.
//
// It does not use statusLeaks: that helper lists only changed or untracked paths, so it would miss state
// that is tracked and unchanged, which is still visible to git and still needs a decision.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { hasTrackedFiles, isIgnored, resolveRepo } from './attach-git.js';

/**
 * Machinery that lives in the repository by default. state, runs and journal move with the state root. The
 * skills manifest has not moved yet, so it is still checked where it is written.
 */
export const MACHINERY_PATHS: readonly string[] = [
  '.ai-kit/state',
  '.ai-kit/runs',
  '.ai-kit/journal',
  '.ai-kit/skills-manifest.json',
];

export interface HygieneResult {
  readonly msg: string;
  readonly status: 'ok' | 'WARN';
  readonly exposed: readonly string[];
}

async function exists(abs: string): Promise<boolean> {
  try {
    await fs.lstat(abs);
    return true;
  } catch {
    return false;
  }
}

function labelOf(root: string, rel: string): string {
  return `${rel} (${hasTrackedFiles(root, rel) ? 'tracked' : 'untracked'})`;
}

export async function checkHygiene(cwd: string): Promise<HygieneResult> {
  const repo = resolveRepo(cwd);
  if (repo === null) {
    return { msg: 'not a git repository; nothing to hide', status: 'ok', exposed: [] };
  }
  const exposed: string[] = [];
  for (const rel of MACHINERY_PATHS) {
    if (!(await exists(path.join(repo.root, rel)))) continue;
    if (!isIgnored(repo.root, rel)) exposed.push(rel);
  }
  if (exposed.length === 0) {
    return { msg: 'no machinery state visible to git', status: 'ok', exposed };
  }
  const listed = exposed.map((rel) => labelOf(repo.root, rel)).join(', ');
  return {
    msg: `visible to git: ${listed}; run 'kit attach global' to hide them`,
    status: 'WARN',
    exposed,
  };
}
