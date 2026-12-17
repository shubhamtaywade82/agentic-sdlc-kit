// packages/core/src/verification/stop-gate/fingerprint.ts
//
// The tree+commands fingerprint. Git is the only substrate; any failure to
// read it yields null, which disarms the skip (fail-safe direction).

import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { kitStateRoot } from '../../workflows/state-root.js';
import { sha256 } from './digest.js';

const execFileAsync = promisify(execFile);

/**
 * Repo-relative prefixes of the kit state root, outermost first. The kit's
 * own state root (journal, records — including THIS gate's record) must not
 * re-arm the gate it just wrote. Git lists an untracked directory as its
 * OUTERMOST untracked ancestor, so `kit-state/<proj>-<hash>/` may appear as
 * `?? kit-state/` — every prefix is therefore excluded. Empty when the state
 * root lives outside the repository (nothing to strip then).
 */
function stateRootPrefixes(projectRoot: string, env: NodeJS.ProcessEnv): string[] {
  const stateRoot = kitStateRoot(projectRoot, env);
  const rel = path.relative(projectRoot, stateRoot).split(path.sep).join('/');
  if (rel === '' || rel.startsWith('../')) return [];
  const segments = rel.split('/');
  const prefixes: string[] = [];
  for (let i = 1; i <= segments.length; i++) {
    prefixes.push(segments.slice(0, i).join('/'));
  }
  return prefixes;
}

/** True when a `git status --porcelain` line must not count toward the fingerprint. */
function isDroppedStatusLine(line: string, excluded: readonly string[]): boolean {
  const trimmed = line.trimEnd();
  if (trimmed === '') return true;
  const rest = trimmed.slice(3);
  const target = rest.includes(' -> ') ? rest.split(' -> ')[1]! : rest;
  return excluded.some((prefix) => target === prefix || target.startsWith(`${prefix}/`));
}

function filterStatus(stdout: string, excluded: readonly string[]): string {
  return stdout
    .split('\n')
    .filter((line) => !isDroppedStatusLine(line, excluded))
    .join('\n');
}

/**
 * The tree+commands fingerprint: HEAD commit, the `git status --porcelain`
 * snapshot, and the exact commands the gate runs (so a profile change
 * re-arms the gate). NULL when git is unavailable (no repo, missing
 * binary): the gate then never skips, which is the fail-safe direction —
 * an unverifiable tree always gets checked.
 */
export async function fingerprintTree(
  projectRoot: string,
  commands: readonly (readonly string[])[] = [],
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  let head: string;
  let status: string;
  try {
    const headRes = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: projectRoot });
    head = headRes.stdout.trim();
    const statusRes = await execFileAsync('git', ['status', '--porcelain'], { cwd: projectRoot });
    status = filterStatus(statusRes.stdout, stateRootPrefixes(projectRoot, env));
  } catch {
    return null;
  }
  const commandsText = commands.map((c) => c.join('\u0000')).join('\u0001');
  return sha256(`${head}\u0001${status}\u0001${commandsText}`);
}
