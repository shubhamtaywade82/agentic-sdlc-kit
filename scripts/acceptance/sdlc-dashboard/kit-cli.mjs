// scripts/acceptance/sdlc-dashboard/kit-cli.mjs
//
// Runs the built kit CLI as a process. The harness drives the kit the way a person
// does, through its commands, so it imports nothing from the packages.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const FEATURE = 'FEATURE-001';
export const TASK = 'TASK-001';

const CLI_ENTRY = fileURLToPath(new URL('../../../packages/cli/dist/index.js', import.meta.url));

// A non-zero exit throws with the CLI's own message, so a failed step stops the harness.
export function runKit(root, args) {
  const result = spawnSync(process.execPath, [CLI_ENTRY, ...args], { cwd: root, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new Error(`kit ${args.join(' ')} exited ${result.status}: ${detail}`);
  }
  return result.stdout;
}
