// packages/cli/src/application/bootstrap/host-detection.ts
//
// Detects the AI host from the environment and repository. Detection is a
// hint only: a host named on the command line (`kit bootstrap <host>`) always wins.

import path from 'node:path';
import { existsSync } from 'node:fs';

export type HostId = 'claude-code' | 'opencode' | 'cursor' | 'codex' | 'agy' | 'unknown';

export function detectHost(env: NodeJS.ProcessEnv, cwd: string): HostId {
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return 'claude-code';
  const home = env.HOME;
  // Without HOME a home-relative path would resolve against the process's working directory.
  const inHome = (...parts: string[]): boolean =>
    home !== undefined && home !== '' && existsSync(path.join(home, ...parts));
  if (inHome('.claude', 'settings.json')) return 'claude-code';
  if (existsSync(path.join(cwd, 'opencode.json')) || inHome('.config', 'opencode', 'opencode.json'))
    return 'opencode';
  if (existsSync(path.join(cwd, '.cursor', 'mcp.json')) || inHome('.cursor', 'mcp.json'))
    return 'cursor';
  if (env.CODEX_HOME || inHome('.codex', 'config.toml')) return 'codex';
  if (inHome('.antigravity')) return 'agy';
  return 'unknown';
}
