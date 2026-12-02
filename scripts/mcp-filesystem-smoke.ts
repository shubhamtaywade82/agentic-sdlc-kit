// scripts/mcp-filesystem-smoke.ts
//
// A manual check, not part of CI. It starts the pinned reference filesystem server in
// read-only mode over the committed Node fixture, through the kit's own client, and reports
// what that server offers. It fails if the server offers a tool whose name reads as a write,
// because a read-only server must not expose one. It then makes one read through the kit's
// broker, so the whole path is exercised once against a real server.
//
// Run: pnpm run mcp:smoke   (needs network access for npx to fetch the pinned package)

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseServerConfig } from '../packages/cli/src/application/external-mcp/server-config.js';
import { withConnectedClient } from '../packages/cli/src/application/external-mcp/client-manager.js';
import { listOfferedTools } from '../packages/cli/src/application/external-mcp/tool-discovery.js';
import { callExternalTool } from '../packages/cli/src/application/external-mcp/tool-broker.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = path.join(ROOT, 'fixtures', 'fixture-node-fullstack');
const PINNED = '@modelcontextprotocol/server-filesystem@2.4.1';
const WRITE_LIKE = /write|create|move|delete|edit|remove|rename|mkdir|modify/i;

function registry(tools: Array<{ name: string; capability: string }>): string {
  return JSON.stringify({
    schemaVersion: 1,
    servers: [
      {
        id: 'fs-fixture',
        command: 'npx',
        args: ['-y', PINNED, '--read-only', FIXTURE],
        // npx needs the sandbox's network settings to reach the registry. They are named here, one by one.
        // The child also gets the SDK's default set (HOME, PATH, SHELL, TERM); nothing else reaches the server.
        envAllowlist: ['HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'NPM_CONFIG_USERCONFIG'],
        timeoutMs: 60_000,
        maxOutputBytes: 262_144,
        tools,
      },
    ],
  });
}

async function main(): Promise<void> {
  const project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-mcp-smoke-'));
  try {
    const probe = parseServerConfig(
      registry([{ name: 'list_directory', capability: 'repository.read' }]),
    );
    if (!probe.ok) throw new Error(probe.error);
    const server = probe.config.servers[0]!;

    const offered = await withConnectedClient(server, project, (client) =>
      listOfferedTools(client, server.timeoutMs),
    );
    console.log(`offered by ${PINNED} (--read-only): ${offered.length} tools`);
    for (const tool of offered)
      console.log(`  ${tool.name}  required=[${(tool.inputSchema.required ?? []).join(',')}]`);

    const writeLike = offered.filter((t) => WRITE_LIKE.test(t.name)).map((t) => t.name);
    if (writeLike.length > 0)
      throw new Error(`read-only server offers write-like tools: ${writeLike.join(', ')}`);
    console.log('no write-like tool offered: ok');

    const listing = offered.find((t) => t.name === 'list_directory');
    if (listing === undefined)
      throw new Error('list_directory not offered; cannot run the broker read');
    await fs.mkdir(path.join(project, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(project, '.ai-kit', 'mcp-servers.json'),
      registry([{ name: 'list_directory', capability: 'repository.read' }]),
    );
    const result = await callExternalTool(project, {
      serverId: 'fs-fixture',
      tool: 'list_directory',
      args: { path: FIXTURE },
    });
    console.log(`broker call list_directory: status=${result.status} recorded=${result.recorded}`);
    if (result.status !== 'success')
      throw new Error(`broker call did not succeed: ${result.status} ${result.reason ?? ''}`);
    // A successful call whose outcome is missing from the ledger is a fault, not a pass.
    if (!result.recorded)
      throw new Error('the call succeeded but its outcome is not in the ledger');
    console.log(
      result.value?.content
        .map((c) => c.text)
        .join('\n')
        .slice(0, 400),
    );
  } finally {
    await fs.rm(project, { recursive: true, force: true });
  }
}

main().catch((err: unknown) => {
  console.error(`mcp smoke failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
