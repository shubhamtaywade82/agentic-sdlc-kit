// The broker, run against a real stdio server in a child process. Every refusal and failure
// below is one the kit must hold across a process boundary: a timeout must end, an oversized
// result must not leak, a secret in the kit's environment must not reach the server, and an
// approval must authorise exactly one call.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { kitStateRoot } from '@agentic-sdlc-kit/core';
import { callExternalTool, executionLogPath, SERVER_CONFIG_PATH } from './index.js';
import { ledgerLockPath } from './ledger-lock.js';
import { digestOf } from './canonical.js';

const FAKE_SERVER = fileURLToPath(new URL('./testing/fake-server.mjs', import.meta.url));

const fake = {
  id: 'fake',
  command: process.execPath,
  args: [FAKE_SERVER],
  envAllowlist: ['FAKE_ALLOWED', 'FAKE_STALL_LIST', 'FAKE_PAGED'],
  timeoutMs: 1500,
  maxInputBytes: 4096,
  maxOutputBytes: 4096,
  tools: [
    { name: 'read_note', capability: 'repository.read' },
    { name: 'write_note', capability: 'repository.write' },
    { name: 'slow', capability: 'repository.read' },
    { name: 'huge', capability: 'repository.read' },
    { name: 'env_probe', capability: 'repository.read' },
    { name: 'fail', capability: 'repository.read' },
    { name: 'ghost', capability: 'repository.read' },
  ],
};

let root: string;
const savedEnv = { ...process.env };

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ext-mcp-'));
  process.env.FAKE_SECRET = 'hunter2-test-only';
  delete process.env.FAKE_ALLOWED;
  delete process.env.FAKE_STALL_LIST;
  delete process.env.FAKE_PAGED;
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
  const text = await fs.readFile(executionLogPath(root), 'utf8').catch(() => '');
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

/** An approval for exactly this call: this tool, these arguments, and a window that is open now. */
function approvalFor(
  tool: string,
  args: Record<string, unknown>,
  overrides: Record<string, unknown> = {},
) {
  return {
    serverId: 'fake',
    tool,
    inputHash: digestOf(args),
    approver: 'user',
    rationale: 'reviewed the diff',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    ...overrides,
  };
}

const WRITE = { path: 'a.md', text: 'x' };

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

  it('runs a state-changing call once, when it carries an approval for these arguments', async () => {
    await registry();
    const result = await callExternalTool(
      root,
      note('write_note', WRITE, { approval: approvalFor('write_note', WRITE) }),
    );
    expect(result.status).toBe('success');
    const started = (await records()).find((r) => r.status === 'started');
    expect(started?.approvalDigest).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('callExternalTool: approvals', () => {
  it('holds a state-changing call that has no approval', async () => {
    await registry();
    const held = await callExternalTool(root, note('write_note', WRITE));
    expect(held).toMatchObject({ status: 'needs_approval', reason: 'approval_required' });
  });

  it('spends an approval: the same approval cannot authorise a second call', async () => {
    await registry();
    const approval = approvalFor('write_note', WRITE);
    expect((await callExternalTool(root, note('write_note', WRITE, { approval }))).status).toBe(
      'success',
    );
    const again = await callExternalTool(root, note('write_note', WRITE, { approval }));
    expect(again).toMatchObject({ status: 'needs_approval', reason: 'approval_reused' });
  });

  it('lets exactly one of two concurrent calls spend an approval', async () => {
    await registry();
    const approval = approvalFor('write_note', WRITE);
    const [a, b] = await Promise.all([
      callExternalTool(root, note('write_note', WRITE, { approval })),
      callExternalTool(root, note('write_note', WRITE, { approval })),
    ]);
    expect([a.status, b.status].sort()).toEqual(['needs_approval', 'success']);
    const spentOn = (await records()).filter((r) => r.status === 'started');
    expect(spentOn).toHaveLength(1);
  });

  it('does not let an approval for different arguments authorise this call', async () => {
    await registry();
    const approval = approvalFor('write_note', { path: 'other.md', text: 'x' });
    const result = await callExternalTool(root, note('write_note', WRITE, { approval }));
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_required' });
  });

  it('does not let an approval for another tool authorise this one', async () => {
    await registry();
    const approval = approvalFor('read_note', WRITE);
    const result = await callExternalTool(root, note('write_note', WRITE, { approval }));
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_required' });
  });

  it('refuses an approval whose window has closed', async () => {
    await registry();
    const approval = approvalFor('write_note', WRITE, {
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    const result = await callExternalTool(root, note('write_note', WRITE, { approval }));
    // An expired approval fails the schema's date check only if it does not parse; a past date parses, so the policy refuses it.
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_expired' });
  });

  it('refuses an approval whose expiry is not a strict ISO instant, as invalid rather than as absent', async () => {
    await registry();
    const approval = approvalFor('write_note', WRITE, { expiresAt: 'March 5, 2026' });
    const result = await callExternalTool(root, note('write_note', WRITE, { approval }));
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_invalid' });
  });

  it('reports an approval that does not match the approval schema as invalid, not as absent', async () => {
    await registry();
    const result = await callExternalTool(
      root,
      note('write_note', WRITE, { approval: { serverId: 'fake', tool: 'write_note' } }),
    );
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_invalid' });
  });

  it('refuses a call while another holder keeps the ledger lock, rather than spending without the check', async () => {
    await registry();
    await fs.mkdir(ledgerLockPath(root), { recursive: true });
    const result = await callExternalTool(
      root,
      note('write_note', WRITE, { approval: approvalFor('write_note', WRITE) }),
      { ledgerWaitMs: 60 },
    );
    expect(result).toMatchObject({ status: 'denied', reason: 'ledger_locked' });
    expect(await records()).toEqual([
      expect.objectContaining({ status: 'denied', reason: 'ledger_locked' }),
    ]);
  });

  it('reclaims a ledger lock left behind by a dead holder', async () => {
    await registry();
    const dir = ledgerLockPath(root);
    await fs.mkdir(dir, { recursive: true });
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await fs.utimes(dir, old, old);
    const result = await callExternalTool(root, note('read_note', { path: 'a' }), {
      ledgerWaitMs: 100,
    });
    expect(result.status).toBe('success');
  });
});

describe('callExternalTool: the calls that are refused before any server is contacted', () => {
  it('refuses a tool the project did not grant', async () => {
    await registry();
    const result = await callExternalTool(root, note('unlisted', {}));
    expect(result).toMatchObject({ status: 'denied', reason: 'not_granted' });
    expect((await records()).map((r) => r.status)).toEqual(['denied']);
  });

  it('refuses arguments over the input limit', async () => {
    await registry();
    const result = await callExternalTool(root, note('read_note', { path: 'x'.repeat(5000) }));
    expect(result).toMatchObject({ status: 'denied', reason: 'input_too_large' });
    expect((await records()).map((r) => r.status)).toEqual(['denied']);
  });

  it('records a string argument spelled like the placeholder under its own digest, not the unserialisable one', async () => {
    await registry();
    await callExternalTool(
      root,
      note('read_note', 'unserialisable-arguments' as unknown as Record<string, unknown>),
    );
    expect((await records())[0]).toMatchObject({ inputHash: digestOf('unserialisable-arguments') });
  });

  it('records arguments that cannot be serialised as refused, rather than throwing', async () => {
    await registry();
    const result = await callExternalTool(root, note('read_note', { path: 1n }));
    expect(result).toMatchObject({ status: 'denied', reason: 'input_invalid', recorded: true });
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
    await fs.mkdir(kitStateRoot(root), { recursive: true });
    await fs.writeFile(path.join(kitStateRoot(root), 'state'), 'not a directory');
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result).toMatchObject({ status: 'denied', reason: 'record_failed', recorded: false });
    expect(result.value).toBeUndefined();
  });

  it('keeps the intended outcome when a refusal cannot be recorded, so the cause is not lost', async () => {
    await registry();
    await fs.mkdir(kitStateRoot(root), { recursive: true });
    await fs.writeFile(path.join(kitStateRoot(root), 'state'), 'not a directory');
    const result = await callExternalTool(root, note('unlisted', {}));
    expect(result).toMatchObject({
      status: 'denied',
      reason: 'record_failed',
      recorded: false,
      intended: { status: 'denied', reason: 'not_granted' },
    });
  });

  it('refuses a state-changing call when the spend ledger cannot be read, so approvals cannot be checked', async () => {
    await registry();
    await fs.mkdir(executionLogPath(root), { recursive: true });
    const result = await callExternalTool(
      root,
      note('write_note', WRITE, { approval: approvalFor('write_note', WRITE) }),
    );
    expect(result).toMatchObject({ status: 'denied', reason: 'record_failed' });
    expect(result.value).toBeUndefined();
  });
});

describe('callExternalTool: the calls that reach a server and fail', () => {
  it('refuses arguments that miss a required key, after discovery confirms the declared shape', async () => {
    await registry();
    const result = await callExternalTool(root, note('read_note', {}));
    expect(result).toMatchObject({ status: 'denied', reason: 'input_invalid' });
    expect((await records()).map((r) => r.status)).toEqual(['started', 'denied']);
  });

  it('reports a granted tool the server does not offer as tool_unavailable, a failure and not a refusal', async () => {
    await registry();
    const result = await callExternalTool(root, note('ghost', {}));
    expect(result).toMatchObject({ status: 'failed', reason: 'tool_unavailable' });
    expect((await records()).map((r) => r.status)).toEqual(['started', 'failed']);
  });

  it('ends a call that outlives its timeout as a timeout, instead of hanging', async () => {
    await registry();
    const t0 = Date.now();
    const result = await callExternalTool(root, note('slow', {}));
    expect(result).toMatchObject({ status: 'timeout', reason: 'timeout' });
    // The server would answer after 30 seconds. The call returns at the timeout. Closing the connection then waits
    // up to the SDK's grace period before it signals the child, so the bound is generous on purpose.
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect((await records()).at(-1)).toMatchObject({ status: 'timeout', reason: 'timeout' });
  });

  it('bounds the listing by the server timeout, so a server that stalls after the handshake still ends', async () => {
    process.env.FAKE_STALL_LIST = '1';
    await registry();
    const t0 = Date.now();
    const result = await callExternalTool(root, note('read_note', { path: 'a' }));
    expect(result).toMatchObject({ status: 'timeout', reason: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect((await records()).at(-1)).toMatchObject({ status: 'timeout' });
  });

  it('finds a granted tool that the server lists on a later page', async () => {
    process.env.FAKE_PAGED = '1';
    await registry();
    const result = await callExternalTool(root, note('env_probe', {}));
    expect(result.status).toBe('success');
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
