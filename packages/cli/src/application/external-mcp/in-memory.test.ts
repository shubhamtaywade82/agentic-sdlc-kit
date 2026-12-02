// The broker over the SDK's in-memory transport: the same behaviours as the real-process tests, without a
// child process. A failure here is a broker failure, not a process one. The transport is injected through the
// narrow seam CallOptions.transport, which only the tests pass. Production calls leave it unset.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InMemoryTransport, type Transport } from '@modelcontextprotocol/client';
import { Server } from '@modelcontextprotocol/server';
import { callExternalTool, SERVER_CONFIG_PATH } from './index.js';

const TOOLS = [
  {
    name: 'read_note',
    description: 'Echo a note path.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
];

interface MemoryServer {
  readonly transport: () => Transport;
  readonly opened: () => number;
  readonly closed: () => number;
}

/** A fresh in-memory server per connection, so each call's connection is observable on its own. */
function memoryServer(options: { stallCalls?: boolean } = {}): MemoryServer {
  let opened = 0;
  let closed = 0;
  return {
    transport: () => {
      opened += 1;
      const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
      const server = new Server(
        { name: 'memory-fake', version: '0.0.0' },
        { capabilities: { tools: {} } },
      );
      server.setRequestHandler('tools/list', async () => ({ tools: TOOLS }));
      server.setRequestHandler('tools/call', async (request) => {
        if (options.stallCalls === true) return new Promise(() => {});
        const args = request.params.arguments ?? {};
        return { content: [{ type: 'text', text: `note:${String(args.path)}` }] };
      });
      serverSide.onclose = () => {
        closed += 1;
      };
      void server.connect(serverSide);
      return clientSide;
    },
    opened: () => opened,
    closed: () => closed,
  };
}

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ext-memory-'));
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, SERVER_CONFIG_PATH),
    JSON.stringify({
      schemaVersion: 1,
      servers: [
        {
          id: 'mem',
          command: 'unused-because-the-transport-is-in-memory',
          timeoutMs: 1500,
          tools: [
            { name: 'read_note', capability: 'repository.read' },
            { name: 'write_note', capability: 'repository.write' },
          ],
        },
      ],
    }),
  );
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const READ = { serverId: 'mem', tool: 'read_note', args: { path: 'a.md' } };

describe('callExternalTool over the in-memory transport', () => {
  it('lists and calls a granted tool, and closes the connection afterwards', async () => {
    const memory = memoryServer();
    const result = await callExternalTool(root, READ, { transport: memory.transport });
    expect(result).toMatchObject({ status: 'success' });
    expect(result.value?.content).toEqual([{ type: 'text', text: 'note:a.md' }]);
    expect(memory.opened()).toBe(1);
    await new Promise((resolve) => setImmediate(resolve));
    expect(memory.closed()).toBe(memory.opened());
  });

  it('refuses a tool the project did not grant before any connection is made', async () => {
    const memory = memoryServer();
    const result = await callExternalTool(
      root,
      { ...READ, tool: 'delete_all' },
      { transport: memory.transport },
    );
    expect(result).toMatchObject({ status: 'denied', reason: 'not_granted' });
    expect(memory.opened()).toBe(0);
  });

  it('does not dispatch a state-changing call that has no approval', async () => {
    const memory = memoryServer();
    const result = await callExternalTool(
      root,
      { serverId: 'mem', tool: 'write_note', args: { path: 'a.md', text: 'x' } },
      { transport: memory.transport },
    );
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_required' });
    expect(memory.opened()).toBe(0);
  });

  it('ends a call the server never answers as a timeout, within the bound, and closes the connection', async () => {
    const memory = memoryServer({ stallCalls: true });
    const t0 = Date.now();
    const result = await callExternalTool(root, READ, { transport: memory.transport });
    expect(result).toMatchObject({ status: 'timeout', reason: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(10_000);
    await new Promise((resolve) => setImmediate(resolve));
    expect(memory.closed()).toBe(memory.opened());
  });
});
