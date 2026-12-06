// packages/cli/src/application/external-mcp/user-registry.ts
//
// The user-level MCP registry: servers are installed once per user and reused by every project.
// It stores definitions only: commands, transports, limits, grants and environment variable
// NAMES. The schema has no field for a value, so a credential cannot be written here by design.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExternalMcpConfig } from '@agentic-sdlc-kit/contracts';
import { loadConfigFile, parseExternalConfig, type ServerConfigResult } from './server-config.js';

export interface RegistryLocation {
  readonly env?: NodeJS.ProcessEnv;
  readonly home?: string;
}

export const USER_REGISTRY_LABEL = 'user MCP registry';

/** $XDG_CONFIG_HOME/agentic-sdlc-kit/mcp/servers.json, or the same under ~/.config. */
export function userRegistryPath(location: RegistryLocation = {}): string {
  const env = location.env ?? process.env;
  const xdg = env.XDG_CONFIG_HOME?.trim();
  const base = xdg ? xdg : path.join(location.home ?? os.homedir(), '.config');
  return path.join(base, 'agentic-sdlc-kit', 'mcp', 'servers.json');
}

export function loadUserRegistry(location: RegistryLocation = {}): Promise<ServerConfigResult> {
  return loadConfigFile(userRegistryPath(location), USER_REGISTRY_LABEL);
}

/** Validates, then writes through a temporary file and a rename, so a crash never leaves half a registry. */
export async function saveUserRegistry(
  config: ExternalMcpConfig,
  location: RegistryLocation = {},
): Promise<void> {
  const checked = parseExternalConfig(JSON.stringify(config), USER_REGISTRY_LABEL);
  if (!checked.ok) throw new Error(checked.error);
  const file = userRegistryPath(location);
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(checked.config, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(temp, file);
}
