// The base branch as the remote the account owner pinned has it (ADR-0062). Nothing in the local repository
// is read for this: its refs, remotes, config and objects can all be written by the agent whose work is being
// judged. Each use fetches into a new, empty repository, with git's own environment and no user config.

import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readAutonomy } from './autonomy-policy.js';

const run = promisify(execFile);
const MAX_BUFFER = 16 * 1024 * 1024;
const TIMEOUT_MS = 60_000;
/** Fixed system paths, so that a PATH set for the session cannot choose the program. */
const GIT_PATHS = ['/usr/bin/git', '/bin/git'];
const PROXY_VARS = ['HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy'];

/** Reads a regular file of the base branch, or null when the branch does not have it. */
export type ReadBase = (relPath: string) => Promise<Buffer | null>;

function gitEnv(): NodeJS.ProcessEnv {
  const proxy = PROXY_VARS.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]);
  return {
    ...Object.fromEntries(proxy),
    PATH: '/usr/bin:/bin',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
}

async function gitIn(dir: string, args: readonly string[]): Promise<Buffer | null> {
  const git = GIT_PATHS.find((candidate) => existsSync(candidate));
  if (git === undefined) return null;
  try {
    const options = { cwd: dir, env: gitEnv(), maxBuffer: MAX_BUFFER, timeout: TIMEOUT_MS };
    const { stdout } = await run(git, [...args], { ...options, encoding: 'buffer' });
    return stdout;
  } catch {
    return null;
  }
}

async function readFrom(dir: string, relPath: string): Promise<Buffer | null> {
  const wanted = path.posix.normalize(relPath);
  const listing = await gitIn(dir, ['ls-tree', '-z', 'FETCH_HEAD', '--', wanted]);
  const entry = /^100(?:644|755) blob ([0-9a-f]+)\t([^\0]*)\0$/.exec(listing?.toString('utf8') ?? '');
  if (entry === null || entry[2] !== wanted) return null;
  return gitIn(dir, ['cat-file', 'blob', entry[1]!]);
}

async function fetched(dir: string, base: string): Promise<boolean> {
  if ((await gitIn(dir, ['init', '-q', '--bare'])) === null) return false;
  return (await gitIn(dir, ['fetch', '-q', '--depth=1', '--no-tags', '--', base, 'HEAD'])) !== null;
}

/** Runs `use` over the pinned base branch, or over null when the mode is off or it cannot be read. */
export async function withBase<T>(projectRoot: string, use: (read: ReadBase | null) => Promise<T>): Promise<T> {
  const state = readAutonomy(projectRoot);
  if (!state.enabled) return use(null);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-base-'));
  try {
    const ready = await fetched(dir, state.base);
    return await use(ready ? (relPath) => readFrom(dir, relPath) : null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
