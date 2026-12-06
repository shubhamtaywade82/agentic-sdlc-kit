// packages/cli/src/application/external-mcp/server-config.ts
//
// Loads and validates .ai-kit/mcp-servers.json, the project's registry of external MCP
// servers. A missing file means no external servers, which is the default. An invalid
// file is an error the caller must report: a partly read registry could silently drop a
// restriction or a grant.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ExternalMcpConfigSchema, type ExternalMcpConfig } from '@agentic-sdlc-kit/contracts';

export const SERVER_CONFIG_PATH = path.join('.ai-kit', 'mcp-servers.json');

export type ServerConfigResult =
  { ok: true; config: ExternalMcpConfig } | { ok: false; error: string };

// A fresh object per call: a caller that mutates the config must not change the default for every later load.
export const noServers = (): ExternalMcpConfig => ({ schemaVersion: 1, servers: [] });

/** Reads and validates one registry file. A missing file means no servers; any other problem is an error. */
export async function loadConfigFile(file: string, label: string): Promise<ServerConfigResult> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, config: noServers() };
    return { ok: false, error: `cannot read ${label}` };
  }
  return parseExternalConfig(text, label);
}

export function loadServerConfig(projectRoot: string): Promise<ServerConfigResult> {
  return loadConfigFile(path.join(projectRoot, SERVER_CONFIG_PATH), SERVER_CONFIG_PATH);
}

function firstDuplicate(values: readonly string[]): string | undefined {
  return values.find((v, i) => values.indexOf(v) !== i);
}

/** Parses and validates registry text. `label` names the file in every error message. */
export function parseExternalConfig(text: string, label: string): ServerConfigResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: `${label} is not valid JSON` };
  }
  const parsed = ExternalMcpConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? issue.path.join('.') : '(root)';
    return { ok: false, error: `${label}: ${where}: ${issue?.message ?? 'invalid'}` };
  }
  const dupServer = firstDuplicate(parsed.data.servers.map((s) => s.id));
  if (dupServer !== undefined)
    return { ok: false, error: `${label}: duplicate server id '${dupServer}'` };
  for (const server of parsed.data.servers) {
    const dupTool = firstDuplicate(server.tools.map((t) => t.name));
    if (dupTool !== undefined) {
      return { ok: false, error: `${label}: server '${server.id}' grants tool '${dupTool}' twice` };
    }
  }
  return { ok: true, config: parsed.data };
}

export function parseServerConfig(text: string): ServerConfigResult {
  return parseExternalConfig(text, SERVER_CONFIG_PATH);
}
