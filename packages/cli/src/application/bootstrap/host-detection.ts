// packages/cli/src/application/bootstrap/host-detection.ts
//
// Detects the AI host from the environment and repository. Detection is a
// hint only: `kit bootstrap --host` always wins.

import path from 'node:path';
import { existsSync } from 'node:fs';

export type HostId = 'claude-code' | 'opencode' | 'cursor' | 'codex' | 'agy' | 'unknown';

export function detectHost(env: NodeJS.ProcessEnv, cwd: string): HostId {
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return 'claude-code';
  if (existsSync(path.join((env.HOME ?? process.env.HOME ?? ''), '.claude', 'settings.json'))) return 'claude-code';
  if (
    existsSync(path.join(cwd, 'opencode.json')) ||
    existsSync(path.join((env.HOME ?? process.env.HOME ?? ''), '.config', 'opencode', 'opencode.json'))
  ) {
    return 'opencode';
  }
  if (
    existsSync(path.join(cwd, '.cursor', 'mcp.json')) ||
    existsSync(path.join((env.HOME ?? process.env.HOME ?? ''), '.cursor', 'mcp.json'))
  ) {
    return 'cursor';
  }
  if (env.CODEX_HOME || existsSync(path.join((env.HOME ?? process.env.HOME ?? ''), '.codex', 'config.toml'))) {
    return 'codex';
  }
  if (existsSync(path.join((env.HOME ?? process.env.HOME ?? ''), '.antigravity'))) return 'agy';
  return 'unknown';
}