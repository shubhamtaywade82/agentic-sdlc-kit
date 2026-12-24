// packages/core/src/verification/stop-gate/fingerprint.ts
//
// The tree+commands fingerprint. Git is the only substrate; any failure to
// read it yields null, which disarms the skip and the session baseline
// (fail-safe direction).

import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { kitStateRoot } from '../../workflows/state-root.js';
import { sha256 } from './digest.js';
import { treeState } from './tree-state.js';

const execFileAsync = promisify(execFile);

/**
 * The repository-relative path of the kit state root, whose own files (journal,
 * records — including THIS gate's record) must not re-arm the gate that just
 * wrote them. Null when the state root lies outside the repository.
 */
async function stateRootPrefix(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<string | null> {
  const res = await execFileAsync('git', ['rev-parse', '--show-prefix'], { cwd: projectRoot });
  const inProject = path.relative(projectRoot, kitStateRoot(projectRoot, env));
  const rel = path.posix.join(res.stdout.trim(), inProject.split(path.sep).join('/'));
  return rel === '.' || rel === '..' || rel.startsWith('../') ? null : rel;
}

/**
 * The tree+commands fingerprint: HEAD commit, the changed and untracked files
 * with their content, and the exact commands the gate runs (so a profile
 * change re-arms the gate). NULL when the tree cannot be read (no repo,
 * missing binary, unreadable file): the gate then never skips and never
 * treats a failure as pre-existing.
 */
export async function fingerprintTree(
  projectRoot: string,
  commands: readonly (readonly string[])[] = [],
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  let tree: string;
  try {
    tree = await treeState(projectRoot, await stateRootPrefix(projectRoot, env));
  } catch {
    return null;
  }
  const commandsText = commands.map((c) => c.join('\u0000')).join('\u0001');
  return sha256(`${tree}\u0001${commandsText}`);
}
