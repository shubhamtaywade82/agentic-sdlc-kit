// packages/cli/src/commands/host-apply-keypath.test.ts
//
// An MCP target writes one server entry under a key path. The kit's own entries
// go under "mcpServers" (Claude, Cursor, Gemini); OpenCode nests them under
// "mcp" -> "servers". Other servers and unrelated keys in the file must survive.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HostTarget } from '@agentic-sdlc-kit/core';
import { applyTarget } from './host-apply.js';

const openCodeKit: HostTarget = {
  path: 'opencode.json',
  mode: 'mcp-server',
  serverId: 'kit',
  keyPath: ['mcp', 'servers'],
  content: JSON.stringify({ type: 'local', command: ['kit', 'mcp'] }),
};

describe('applyTarget: mcp-server key paths', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-apply-keypath-'));
  });
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const read = async (): Promise<Record<string, unknown>> =>
    JSON.parse(await fs.readFile(path.join(root, 'opencode.json'), 'utf8')) as Record<string, unknown>;

  it('merges the kit entry under mcp.servers and keeps other servers and unrelated keys', async () => {
    await fs.writeFile(
      path.join(root, 'opencode.json'),
      JSON.stringify({
        $schema: 'https://opencode.ai/config.json',
        theme: 'dark',
        mcp: { servers: { other: { type: 'remote', url: 'https://example.invalid/mcp' } } },
      }),
    );
    const res = await applyTarget(root, openCodeKit, { force: false, dryRun: false });
    expect(res.action).toBe('updated');
    const doc = await read();
    expect(doc['$schema']).toBe('https://opencode.ai/config.json');
    expect(doc['theme']).toBe('dark');
    expect(doc['mcp']).toEqual({
      servers: {
        other: { type: 'remote', url: 'https://example.invalid/mcp' },
        kit: { type: 'local', command: ['kit', 'mcp'] },
      },
    });
  });

  it('creates the nested path in a new file', async () => {
    const res = await applyTarget(root, openCodeKit, { force: false, dryRun: false });
    expect(res.action).toBe('created');
    expect(await read()).toEqual({ mcp: { servers: { kit: { type: 'local', command: ['kit', 'mcp'] } } } });
  });

  it('refuses to replace a kit entry the user changed, unless forced', async () => {
    await fs.writeFile(
      path.join(root, 'opencode.json'),
      JSON.stringify({ mcp: { servers: { kit: { type: 'local', command: ['/opt/mine/kit'] } } } }),
    );
    const refused = await applyTarget(root, openCodeKit, { force: false, dryRun: false });
    expect(refused.action).toBe('refused');
    const forced = await applyTarget(root, openCodeKit, { force: true, dryRun: false });
    expect(forced.action).toBe('updated');
    expect(await read()).toEqual({ mcp: { servers: { kit: { type: 'local', command: ['kit', 'mcp'] } } } });
  });

  it('refuses when a segment of the key path is not an object, rather than overwriting it', async () => {
    await fs.writeFile(path.join(root, 'opencode.json'), JSON.stringify({ mcp: 'off' }));
    const res = await applyTarget(root, openCodeKit, { force: true, dryRun: false });
    expect(res.action).toBe('refused');
    expect(res.reason).toMatch(/"mcp.servers" is not an object/);
  });

  it('keeps writing mcpServers for targets without a key path', async () => {
    const claude: HostTarget = { path: '.mcp.json', mode: 'mcp-server', serverId: 'kit', content: '{"command":"kit"}' };
    await applyTarget(root, claude, { force: false, dryRun: false });
    expect(JSON.parse(await fs.readFile(path.join(root, '.mcp.json'), 'utf8'))).toEqual({
      mcpServers: { kit: { command: 'kit' } },
    });
  });

  it('should update without --force when only the env of the kit entry differs', async () => {
    const claudeKit: HostTarget = {
      path: '.mcp.json',
      mode: 'mcp-server',
      serverId: 'kit',
      content: JSON.stringify({ command: 'kit', args: ['mcp'], env: { PATH: '/new/bin' } }),
    };
    await fs.writeFile(
      path.join(root, '.mcp.json'),
      JSON.stringify({ mcpServers: { kit: { command: 'kit', args: ['mcp'], env: { PATH: '/old/bin' } } } }),
    );
    const res = await applyTarget(root, claudeKit, { force: false, dryRun: false });
    expect(res.action).toBe('updated');
    expect(JSON.parse(await fs.readFile(path.join(root, '.mcp.json'), 'utf8'))).toEqual({
      mcpServers: { kit: { command: 'kit', args: ['mcp'], env: { PATH: '/new/bin' } } },
    });
  });

  it('should still refuse without --force when the command of the kit entry differs', async () => {
    const claudeKit: HostTarget = {
      path: '.mcp.json',
      mode: 'mcp-server',
      serverId: 'kit',
      content: JSON.stringify({ command: 'kit', args: ['mcp'], env: { PATH: '/new/bin' } }),
    };
    await fs.writeFile(
      path.join(root, '.mcp.json'),
      JSON.stringify({ mcpServers: { kit: { command: '/opt/mine/kit', args: ['mcp'], env: { PATH: '/new/bin' } } } }),
    );
    const res = await applyTarget(root, claudeKit, { force: false, dryRun: false });
    expect(res.action).toBe('refused');
  });

  it('should report unchanged when the entry and its env are identical', async () => {
    const entry = { command: 'kit', args: ['mcp'], env: { PATH: '/same/bin' } };
    const claudeKit: HostTarget = {
      path: '.mcp.json',
      mode: 'mcp-server',
      serverId: 'kit',
      content: JSON.stringify(entry),
    };
    await fs.writeFile(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { kit: entry } }));
    const res = await applyTarget(root, claudeKit, { force: false, dryRun: false });
    expect(res.action).toBe('unchanged');
  });
});
