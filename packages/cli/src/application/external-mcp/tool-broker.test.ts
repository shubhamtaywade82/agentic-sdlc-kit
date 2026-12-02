// The broker, run against a real stdio server in a child process. Every refusal and failure
// below is one the kit must hold across a process boundary: a timeout must end, an oversized
// result must not leak, a secret in the kit's environment must not reach the server.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { callExternalTool, EXECUTION_LOG_PATH, SERVER_CONFIG_PATH } from './index.js';

const FAKE_SERVER = fileURLToPath(new URL('./testing/fake-server.mjs', import.meta.url));

const fake = {
  id: 'fake',
  command: process.execPath,
  args: [FAKE_SERVER],
  envAllowlist: ['FAKE_ALLOWED'],
  timeoutMs: 1500,
  maxInputBytes: 4096,
  maxOutputBytes: 4096,
  tools: [
    { name: 'read_note', capability: 'repository.read' },
    { name: 'write_note', capability: 'repository.write' },
    { name: 'slow', capability: 'network.access' },
    { name: 'huge', capability: 'network.access' },
    { name: 'env_probe', capability: 'network.access' },
    { name: 'fail', capability: 'network.access' },
    { name: 'ghost', capability: 'repository.read' },
  ],
};

let root: string;
const savedEnv = { ...process.env };

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ext-mcp-'));
  process.env.FAKE_SECRET = 'hunter2-test-only';
  delete process.env.FAKE_ALLOWED;
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
  process.env = { ...savedEnv };
});

async function registry(servers: unknown[] = [fake]): Promise<void> {
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, SERVER_CONFIG_PATH),
    JSON.stringify({ schemaVersion: 1, servers }),
  );
}

async function records(): Promise<Array<Record<string, unknown>>> {
  const text = await fs.readFile(path.join(root, EXECUTION_LOG_PATH), 'utf8').catch(() => '');
  return text.trim() === ''
    ? []
    : text
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
}

const note = (tool: string, args: Record<string, unknown>, extra = {}) => ({
  serverId: 'fake',
  tool,
  args,
  ...extra,
});

describe('callExternalTool: the calls that run', () => {
  it('runs a granted read and records a start and an outcome, never the arguments', async () => {
    await registry();
    const result = await callExternalTool(root, note('read_note', { path: 'plan-private.md' }));
    expect(result).toMatchObject({ status: 'success', recorded: true });
    expect(result.value?.content).toEqual([{ type: 'text', text: 'note:plan-private.md' }]);
    const log = await records();
    expect(log.map((r) => r.status)).toEqual(['started', 'success']);
    expect(log[0]!.executionId).toBe(log[1]!.executionId);
    expect(log[1]!.capabilityGranted).toBe('repository.read');
    expect(JSON.stringify(log)).not.toContain('plan-private.md');
  });

  it('passes only allowlisted environment variables to the server', async () => {
    process.env.FAKE_ALLOWED = 'yes';
    await registry();
    const result = await callExternalTool(root, note('env_probe', {}));
    expect(result.value?.content[0]?.text).toBe('allowed=present secret=absent');
  });
});

describe('callExternalTool: the calls that are refused', () => {
  it('refuses a tool the project did not grant before any process starts', async () => {
    await registry();
    const result = await callExternalTool(root, note('unlisted', {}));
    expect(result).toMatchObject({ status: 'denied', reason: 'not_granted' });
    expect((await records()).map((r) => r.status)).toEqual(['denied']);
  });

  it('refuses a granted tool the server does not offer, after the server is contacted', async () => {
    await registry();
    const result = await callExternalTool(root, note('ghost', {}));
    expect(result).toMatchObject({ status: 'denied', reason: 'not_granted' });
    expect((await records()).map((r) => r.status)).toEqual(['started', 'denied']);
  });

  it('holds a state-changing call until an approval names this server and this tool', async () => {
    await registry();
    const held = await callExternalTool(root, note('write_note', { path: 'a.md', text: 'x' }));
    expect(held).toMatchObject({ status: 'needs_approval', reason: 'approval_required' });
    const approved = await callExternalTool(
      root,
      note(
        'write_note',
        { path: 'a.md', text: 'x' },
        {
          approval: {
            serverId: 'fake',
            tool: 'write_note',
            approver: 'user',
            rationale: 'reviewed the diff',
          },
        },
      ),
    );
    expect(approved.status).toBe('success');
  });

  it('does not treat an approval for another tool as approval for this one', async () => {
    await registry();
    const result = await callExternalTool(
      root,
      note(
        'write_note',
        { path: 'a.md', text: 'x' },
        {
          approval: {
            serverId: 'fake',
            tool: 'read_note',
            approver: 'user',
            rationale: 'reviewed',
          },
        },
      ),
    );
    expect(result.status).toBe('needs_approval');
  });

  it('ignores an approval that does not match the approval schema', async () => {
    await registry();
    const result = await callExternalTool(
      root,
      note(
        'write_note',
        { path: 'a.md', text: 'x' },
        { approval: { serverId: 'fake', tool: 'write_note' } },
      ),
    );
    expect(result.status).toBe('needs_approval');
  });

  it('refuses arguments that miss a required key, after discovery confirms the declared shape', async () => {
    await registry();
    const result = await callExternalTool(root, note('read_note', {}));
    expect(result).toMatchObject({ status: 'denied', reason: 'input_invalid' });
    expect((await records()).map((r) => r.status)).toEqual(['started', 'denied']);
  });

  it('refuses arguments over the input limit before any process starts', async () => {
    await registry();
    const result = await callExternalTool(root, note('read_note', { path: 'x'.repeat(5000) }));
    expect(result).toMatchObject({ status: 'denied', reason: 'input_too_large' });
    expect((await records()).map((r) => r.status)).toEqual(['denied']);
  });

  it('refuses a disabled server', async () => {
    await registry([{ ...fake, enabled: false }]);
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result).toMatchObject({ status: 'denied', reason: 'server_disabled' });
  });

  it('refuses a server id the registry does not name, with no record, since nothing is attributable', async () => {
    await registry();
    const result = await callExternalTool(root, { serverId: 'nope', tool: 'read_note', args: {} });
    expect(result).toMatchObject({ status: 'denied', reason: 'unknown_server', recorded: false });
    expect(await records()).toEqual([]);
  });

  it('treats a missing registry as no external servers, not as an error', async () => {
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result.reason).toBe('unknown_server');
  });

  it('refuses every call when the registry is invalid, rather than reading part of it', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, SERVER_CONFIG_PATH), '{ "schemaVersion": 1, "servers": [');
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result).toMatchObject({ status: 'denied', reason: 'config_invalid' });
  });

  it('refuses the call, and does not contact the server, when the start record cannot be written', async () => {
    await registry();
    await fs.writeFile(path.join(root, '.ai-kit', 'state'), 'not a directory');
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result).toMatchObject({ status: 'denied', reason: 'record_failed', recorded: false });
    expect(result.value).toBeUndefined();
  });
});

describe('callExternalTool: the calls that fail, and how each one ends', () => {
  it('ends a call that outlives its timeout as a timeout, instead of hanging', async () => {
    await registry();
    const t0 = Date.now();
    const result = await callExternalTool(root, note('slow', {}));
    expect(result).toMatchObject({ status: 'timeout', reason: 'timeout' });
    // The server would answer after 30 seconds. The call returns at the timeout. Closing the connection then waits
    // up to the SDK's two-second grace period before it signals the child, so the bound is generous on purpose.
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect((await records()).at(-1)).toMatchObject({ status: 'timeout', reason: 'timeout' });
  });

  it('refuses an output over the limit whole, returning no part of it', async () => {
    await registry();
    const result = await callExternalTool(root, note('huge', {}));
    expect(result).toMatchObject({ status: 'failed', reason: 'output_too_large' });
    expect(result.value).toBeUndefined();
  });

  it('reports a tool-level error without recording or returning its text', async () => {
    await registry();
    const result = await callExternalTool(root, note('fail', {}));
    expect(result).toMatchObject({ status: 'failed', reason: 'tool_error' });
    expect(result.value).toBeUndefined();
    expect(JSON.stringify(await records())).not.toContain('hunter2');
  });

  it('reports a server that cannot be started as start_failed, with its executable never run', async () => {
    await registry([{ ...fake, command: path.join(root, 'no-such-binary') }]);
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result).toMatchObject({ status: 'failed', reason: 'start_failed' });
    expect((await records()).map((r) => r.status)).toEqual(['started', 'failed']);
  });
});
