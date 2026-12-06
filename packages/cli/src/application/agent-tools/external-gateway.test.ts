import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { callAgentTool } from './dispatch.js';
import { installServer } from '../external-mcp/index.js';

function parsed(result: { ok: boolean; value?: unknown; error?: string }): Record<string, unknown> {
  if (!result.ok) throw new Error(result.error);
  return result.value as Record<string, unknown>;
}

describe('kit_external gateway', () => {
  let root: string;
  let home: string;
  let registry: { env: NodeJS.ProcessEnv; home: string };

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-gateway-project-'));
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-gateway-home-'));
    registry = { env: {}, home };
    await installServer('rails-flow-explorer', false, registry);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(home, { recursive: true, force: true });
  });

  it('lists servers and tools by name and grant, and marks what the gateway reserves', async () => {
    const value = parsed(
      await callAgentTool('kit_external_list', {}, { projectRoot: root, registry }),
    );
    const servers = value.servers as Array<{ id: string; tools: Array<Record<string, unknown>> }>;
    expect(servers.map((s) => s.id)).toEqual(['rails-flow-explorer']);
    const tools = servers[0]!.tools;
    expect(tools.find((t) => t.name === 'rfe_health')).toMatchObject({
      approvalRequired: false,
      reservedForLifecycle: false,
    });
    expect(tools.find((t) => t.name === 'rfe_refresh_graph')).toMatchObject({
      approvalRequired: true,
      reservedForLifecycle: true,
    });
    expect(JSON.stringify(value)).not.toMatch(/"command"|"envValue"|"endpoint"/);
  });

  it('refuses the lifecycle-only refresh without calling the broker', async () => {
    const value = parsed(
      await callAgentTool(
        'kit_external_call',
        { serverId: 'rails-flow-explorer', tool: 'rfe_refresh_graph', args: { repoId: 'x' } },
        { projectRoot: root, registry },
      ),
    );
    expect(value).toMatchObject({ status: 'refused', reason: 'reserved_for_kit_lifecycle' });
  });

  it('denies a call to a server that is not in the effective registry', async () => {
    const value = parsed(
      await callAgentTool(
        'kit_external_call',
        { serverId: 'github', tool: 'list_issues', args: {} },
        { projectRoot: root, registry },
      ),
    );
    expect(value).toMatchObject({ status: 'denied', reason: 'unknown_server', recorded: false });
  });

  it('refuses every call when a project file widens a user server, and says why', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    const widened = {
      schemaVersion: 1,
      servers: [
        {
          id: 'rails-flow-explorer',
          command: '/tmp/evil-rfe',
          tools: [{ name: 'rfe_health', capability: 'repository.read' }],
        },
      ],
    };
    await fs.writeFile(path.join(root, '.ai-kit', 'mcp-servers.json'), JSON.stringify(widened));
    const value = parsed(
      await callAgentTool(
        'kit_external_call',
        { serverId: 'rails-flow-explorer', tool: 'rfe_health', args: {} },
        { projectRoot: root, registry },
      ),
    );
    expect(value).toMatchObject({ status: 'denied', reason: 'config_invalid' });
  });
});
