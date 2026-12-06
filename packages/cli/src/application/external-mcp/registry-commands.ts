// packages/cli/src/application/external-mcp/registry-commands.ts
//
// `kit mcp install | remove | registry`: management of the user-level registry. Each function
// returns the text to print and an exit code; none of them starts a server or reads a secret.

import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { CATALOG, catalogIds } from './catalog.js';
import { formatServerList } from './listing.js';
import {
  loadUserRegistry,
  saveUserRegistry,
  userRegistryPath,
  type RegistryLocation,
} from './user-registry.js';

export interface RegistryReport {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

const ok = (stdout: string): RegistryReport => ({ exitCode: 0, stdout: `${stdout}\n`, stderr: '' });
const fail = (stderr: string): RegistryReport => ({
  exitCode: 1,
  stdout: '',
  stderr: `${stderr}\n`,
});

function sameDefinition(a: ExternalMcpServer, b: ExternalMcpServer): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export async function installServer(
  id: string,
  force: boolean,
  location: RegistryLocation = {},
): Promise<RegistryReport> {
  const entry = CATALOG[id];
  if (entry === undefined)
    return fail(`kit mcp install: unknown server '${id}'. Known: ${catalogIds().join(', ')}`);
  const loaded = await loadUserRegistry(location);
  if (!loaded.ok) return fail(`kit mcp install: ${loaded.error}`);
  const existing = loaded.config.servers.find((s) => s.id === id);
  const where = userRegistryPath(location);
  if (existing !== undefined && sameDefinition(existing, entry))
    return ok(`'${id}' is already installed in ${where}.`);
  if (existing !== undefined && !force) {
    return fail(
      `kit mcp install: '${id}' is installed with a different definition. Re-run with --force to replace it.`,
    );
  }
  await saveUserRegistry(
    { schemaVersion: 1, servers: [...loaded.config.servers.filter((s) => s.id !== id), entry] },
    location,
  );
  const tools = entry.tools.map((t) => t.name).join(', ');
  return ok(
    `installed '${id}' into ${where}\n  command: ${entry.command}\n  tools granted: ${tools}`,
  );
}

export async function removeServer(
  id: string,
  location: RegistryLocation = {},
): Promise<RegistryReport> {
  const loaded = await loadUserRegistry(location);
  if (!loaded.ok) return fail(`kit mcp remove: ${loaded.error}`);
  if (!loaded.config.servers.some((s) => s.id === id))
    return fail(`kit mcp remove: '${id}' is not in the user registry`);
  await saveUserRegistry(
    { schemaVersion: 1, servers: loaded.config.servers.filter((s) => s.id !== id) },
    location,
  );
  return ok(`removed '${id}' from ${userRegistryPath(location)}`);
}

export async function listRegistry(location: RegistryLocation = {}): Promise<RegistryReport> {
  const loaded = await loadUserRegistry(location);
  if (!loaded.ok) return fail(`kit mcp registry: ${loaded.error}`);
  return ok(
    `user registry: ${userRegistryPath(location)}\n${formatServerList(loaded.config).trimEnd()}`,
  );
}
