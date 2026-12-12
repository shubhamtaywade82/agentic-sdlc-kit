// packages/cli/src/commands/host-mcp.ts
//
// Resolves the machine-specific launch entry for the kit's MCP server, so Cursor starts `kit mcp` with a PATH that
// reaches rfe-mcp, node and rails-ai-context. GUI hosts may not inherit the shell PATH, so the entry carries it.

import { accessSync, constants } from 'node:fs';
import path from 'node:path';
import type { McpServerEntry } from '@agentic-sdlc-kit/core';

/** Commands the kit's Rails code intelligence needs at run time (docs/guides/rails-flow-explorer.md). */
export const RUNTIME_COMMANDS = ['rfe-mcp', 'node', 'rails-ai-context'] as const;

const BASE_DIRS = ['/usr/local/bin', '/usr/bin', '/bin'];

/** First executable named `name` on `pathValue`, or null. */
export function findOnPath(name: string, pathValue: string): string | null {
  for (const dir of pathValue.split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(dir, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // not in this directory; keep searching
    }
  }
  return null;
}

export interface KitMcpResolution {
  /** Null when `kit` itself is not on PATH, because the entry cannot name the kit without it. */
  readonly entry: McpServerEntry | null;
  /** Runtime commands not found on PATH. The entry is still written, so `kit codeintel doctor` can report them. */
  readonly missing: readonly string[];
}

export function resolveKitMcp(env: NodeJS.ProcessEnv): KitMcpResolution {
  const pathValue = env.PATH ?? '';
  const kit = findOnPath('kit', pathValue);
  const runtime = RUNTIME_COMMANDS.map((name) => ({ name, at: findOnPath(name, pathValue) }));
  const missing = runtime.filter((r) => r.at === null).map((r) => r.name);
  if (kit === null) return { entry: null, missing };
  const dirs = [...runtime.flatMap((r) => (r.at ? [path.dirname(r.at)] : [])), ...BASE_DIRS];
  const serverEnv: Record<string, string> = { PATH: [...new Set(dirs)].join(path.delimiter) };
  if (env.XDG_CONFIG_HOME) serverEnv.XDG_CONFIG_HOME = env.XDG_CONFIG_HOME;
  return { entry: { command: kit, args: ['mcp'], env: serverEnv }, missing };
}
