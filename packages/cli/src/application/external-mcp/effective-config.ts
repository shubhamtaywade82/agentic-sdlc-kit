// packages/cli/src/application/external-mcp/effective-config.ts
//
// The configuration a call actually runs under: the user registry, narrowed by the project.
// A project may add servers, disable a user server, drop tools and drop environment names. It
// may not widen anything, because the user registry is where a server's authority is decided.

import type { ExternalMcpConfig, ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { loadServerConfig } from './server-config.js';
import { loadUserRegistry, type RegistryLocation } from './user-registry.js';

export type ServerOrigin = 'user' | 'project' | 'user+project';

export type EffectiveConfigResult =
  | {
      readonly ok: true;
      readonly config: ExternalMcpConfig;
      readonly origins: Readonly<Record<string, ServerOrigin>>;
    }
  | { readonly ok: false; readonly error: string };

export async function loadEffectiveServerConfig(
  projectRoot: string,
  location: RegistryLocation = {},
): Promise<EffectiveConfigResult> {
  const project = await loadServerConfig(projectRoot);
  if (!project.ok) return { ok: false, error: project.error };
  const user = await loadUserRegistry(location);
  if (!user.ok) return { ok: false, error: user.error };
  return mergeServerConfigs(user.config, project.config);
}

function sameArgs(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** A project entry may only narrow the user's server. Anything else is a widening, and it is refused. */
export function narrowServer(
  base: ExternalMcpServer,
  project: ExternalMcpServer,
): ExternalMcpServer | string {
  if (project.command !== base.command || !sameArgs(project.args, base.args))
    return 'command or arguments differ';
  if (project.protocol !== base.protocol) return 'protocol differs';
  if (project.timeoutMs > base.timeoutMs) return 'timeoutMs is larger';
  if (project.maxInputBytes > base.maxInputBytes) return 'maxInputBytes is larger';
  if (project.maxOutputBytes > base.maxOutputBytes) return 'maxOutputBytes is larger';
  if (project.enabled && !base.enabled) return 'enabled although the user registry disables it';
  const extraEnv = project.envAllowlist.filter((name) => !base.envAllowlist.includes(name));
  if (extraEnv.length > 0)
    return `environment names not in the user registry: ${extraEnv.join(', ')}`;
  for (const grant of project.tools) {
    const granted = base.tools.find((t) => t.name === grant.name);
    if (granted === undefined) return `tool '${grant.name}' is not granted by the user registry`;
    if (granted.capability !== grant.capability)
      return `tool '${grant.name}' changes its capability`;
  }
  return {
    ...base,
    enabled: base.enabled && project.enabled,
    envAllowlist: [...project.envAllowlist],
    timeoutMs: project.timeoutMs,
    maxInputBytes: project.maxInputBytes,
    maxOutputBytes: project.maxOutputBytes,
    tools: [...project.tools],
  };
}

export function mergeServerConfigs(
  user: ExternalMcpConfig,
  project: ExternalMcpConfig,
): EffectiveConfigResult {
  const servers = new Map<string, ExternalMcpServer>();
  const origins: Record<string, ServerOrigin> = {};
  for (const server of user.servers) {
    servers.set(server.id, server);
    origins[server.id] = 'user';
  }
  for (const entry of project.servers) {
    const base = servers.get(entry.id);
    if (base === undefined) {
      servers.set(entry.id, entry);
      origins[entry.id] = 'project';
      continue;
    }
    const narrowed = narrowServer(base, entry);
    if (typeof narrowed === 'string') {
      return {
        ok: false,
        error: `project server '${entry.id}' widens the user registry: ${narrowed}`,
      };
    }
    servers.set(entry.id, narrowed);
    origins[entry.id] = 'user+project';
  }
  return { ok: true, config: { schemaVersion: 1, servers: [...servers.values()] }, origins };
}
