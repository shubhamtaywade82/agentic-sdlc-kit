// packages/core/src/workflows/state-root.ts
//
// Single resolver for where the kit's MACHINERY (run state, journal,
// execution/orchestration records) lives. Resolution order:
//   1. KIT_STATE_DIR (environment),
//   2. stateDir in the global config ($XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml),
//   3. <projectRoot>/.ai-kit.
// A relocated root is <parent>/<name>-<hash>/, so two repositories that share a basename never share state.
//
// Deliberately NOT relocated: project.yml, specs and plans. They are
// project-rooted evidence, and Mode 1 reads them from a git worktree.

import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { readGlobalConfig } from '../config/user-config.js';

export const STATE_DIR_ENV = 'KIT_STATE_DIR';

export type StateRootSource = 'env' | 'global-config' | 'default';

export interface StateRootResolution {
  readonly root: string;
  readonly source: StateRootSource;
}

/** Where machinery state lives, and which setting chose that place. The global file is read only when
 *  KIT_STATE_DIR is unset, so an environment override wins without the file being consulted. */
export function resolveStateRoot(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  // The real environment gets the OS home. An explicit environment gets only the home it names, so a
  // caller that passes {} reads no global config at all.
  home: string | undefined = env === process.env ? os.homedir() : undefined,
): StateRootResolution {
  const override = env[STATE_DIR_ENV];
  if (override !== undefined && override !== '') {
    return { root: relocated(override, projectRoot, STATE_DIR_ENV), source: 'env' };
  }
  const configured = readGlobalConfig(env, home).stateDir;
  if (configured !== undefined) {
    const label = 'stateDir in the global config';
    return { root: relocated(configured, projectRoot, label), source: 'global-config' };
  }
  return { root: path.resolve(projectRoot, '.ai-kit'), source: 'default' };
}

export function kitStateRoot(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return resolveStateRoot(projectRoot, env).root;
}

/** `<name>-<hash8>` for a repository root. It names a relocated state directory, and it is the project id
 *  that hosts receive from `kit state-root`, so neither side derives it separately. */
export function projectKey(projectRoot: string): string {
  const root = path.resolve(projectRoot);
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 8);
  return `${path.basename(root)}-${hash}`;
}

/** Fail closed on a relative parent: resolving it against cwd would scatter state. */
function relocated(parent: string, projectRoot: string, label: string): string {
  if (!path.isAbsolute(parent)) {
    throw new Error(`${label} must be an absolute path (got '${parent}')`);
  }
  return path.join(parent, projectKey(projectRoot));
}
