// packages/cli/src/application/agent-tools/mcp-server.test.ts
//
// The typed tool surface served over the Model Context Protocol (item 4). The
// tests run a real MCP client against the server over the SDK's in-memory
// transport, so they exercise the protocol path a host uses, not just the
// dispatcher underneath it.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { exemptFeatureFromClarification } from '@agentic-sdlc-kit/testing';
import { featureRunPath } from '@agentic-sdlc-kit/core';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { createAgentToolServer, TOOLS } from './mcp-server.js';

const dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

async function connectedClient(): Promise<Client> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-mcp-'));
  await exemptFeatureFromClarification(root, 'FEATURE-001');
  dirs.push(root);
  const server = createAgentToolServer({ projectRoot: root });
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'kit-mcp-test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

function textOf(result: unknown): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  return content.map((c) => c.text ?? '').join('');
}

describe('agent tool MCP server', () => {
  it('lists every agent tool, each with a strict input schema', async () => {
    const client = await connectedClient();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'kit_accept_changes',
      'kit_admin_action',
      'kit_adr_search',
      'kit_approve_red_exception',
      'kit_code_changed_impact',
      'kit_code_context',
      'kit_code_explain',
      'kit_code_graph',
      'kit_code_health',
      'kit_code_impact',
      'kit_code_path',
      'kit_code_search',
      'kit_code_source',
      'kit_code_symbol',
      'kit_ecosystem_status',
      'kit_elicit',
      'kit_elicit_exempt',
      'kit_external_call',
      'kit_external_list',
      'kit_learning_record',
      'kit_lesson_decide',
      'kit_next',
      'kit_patterns_search',
      'kit_phase',
      'kit_project_context',
      'kit_review_collect',
      'kit_review_findings',
      'kit_review_resolve',
      'kit_review_status',
      'kit_review_waive',
      'kit_rules_evaluate',
      'kit_rules_explain',
      'kit_rules_resolve',
      'kit_status',
      'kit_submit_approval',
      'kit_tune_decide',
      'kit_verification_status',
      'kit_work_route',
      'kit_workflow',
    ]);
    const phase = tools.find((t) => t.name === 'kit_phase');
    expect(phase?.inputSchema.additionalProperties).toBe(false);
  });

  it('answers kit_next with the protocol action over the wire', async () => {
    const client = await connectedClient();
    const result = await client.callTool({ name: 'kit_next', arguments: { featureId: 'FEATURE-001' } });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).toMatchObject({ requiredAction: 'feature.start' });
  });

  it('refuses a kit_phase call that carries a command, and runs nothing', async () => {
    const client = await connectedClient();
    const outcome = await client
      .callTool({
        name: 'kit_phase',
        arguments: { featureId: 'FEATURE-001', taskId: 'TASK-001', phase: 'red', command: 'rm -rf /' },
      })
      .then(
        (r) => (r.isError ? 'error' : 'ok'),
        () => 'error',
      );
    expect(outcome).toBe('error');
  });

  it('reports a missing run as a tool error, not a success', async () => {
    const client = await connectedClient();
    const outcome = await client
      .callTool({ name: 'kit_status', arguments: { featureId: 'FEATURE-404' } })
      .then((r) => (r.isError ? 'error' : 'ok'), () => 'error');
    expect(outcome).toBe('error');
  });

  it('escapes control characters in an error that quotes a corrupted run state', async () => {
    const client = await connectedClient();
    const file = featureRunPath(dirs.at(-1)!, 'FEATURE-001');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{"a":\u001b[2J}');
    const result = await client.callTool({
      name: 'kit_next',
      arguments: { featureId: 'FEATURE-001' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('\u001b');
    expect(textOf(result)).toContain('\\u001b[2J');
  });

  it('escapes control characters in an approval-tool error that echoes the feature id', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'kit_accept_changes',
      arguments: { featureId: 'FEATURE-\u001b[2J' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('\u001b');
    expect(textOf(result)).toContain('FEATURE-\\u001b[2J');
  });

  it('escapes control characters in an error for a feature id that is not a plain identifier', async () => {
    const client = await connectedClient();
    const result = await client.callTool({
      name: 'kit_elicit',
      arguments: { featureId: 'A/\u202eB' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('\u202e');
    expect(textOf(result)).toContain('A/\\u202eB');
  });
});

describe('the agent tool registry', () => {
  it('registers exactly the contract tool names, once each', () => {
    expect(TOOLS.map((t) => t.name)).toEqual([...AGENT_TOOL_NAMES]);
  });

  it('documents every tool name in the README section for kit mcp', async () => {
    const readme = await fs.readFile(new URL('../../../../../README.md', import.meta.url), 'utf8');
    const start = readme.indexOf('### Agent tools over MCP');
    expect(start).toBeGreaterThanOrEqual(0);
    const section = readme.slice(start, readme.indexOf('\n#', start + 1));
    for (const name of AGENT_TOOL_NAMES) expect(section).toContain(`\`${name}\``);
  });
});
