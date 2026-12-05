// The broker over the SDK's in-memory transport. The configured stdio process is replaced, in this
// file only, by a test double of its factory, so the same broker code runs without a child process.
// Production code has no transport parameter: the double exists only because vi.mock installs it here.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryTransport, type Transport } from '@modelcontextprotocol/client';
import { Server } from '@modelcontextprotocol/server';
import { callExternalTool, SERVER_CONFIG_PATH } from './index.js';
import type * as Stdio from './transport/stdio.js';

// The stdio factory the broker would call for a child process. Each test points `next` at its own server.
const seam = vi.hoisted(() => ({ next: undefined as (() => Transport) | undefined }));

// The bound the stalled call is configured with. The test asserts the call fires at this
// timeout, not merely that it finished inside some generous constant.
const TIMEOUT_MS = 1500;

vi.mock('./transport/stdio.js', async (importOriginal) => ({
  ...(await importOriginal<typeof Stdio>()),
  stdioTransportFor: () => {
    if (seam.next === undefined) throw new Error('no in-memory server was set up for this test');
    return seam.next();
  },
}));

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
  readonly opened: () => number;
  readonly closed: () => number;
  /** The error a server-side connect() rejected with, if it ever did. */
  readonly connectError: () => unknown;
}

interface Behaviour {
  readonly stallCalls?: boolean;
}

/** A fresh in-memory server per connection, so each call's connection is observable on its own. */
function memoryServer(behaviour: Behaviour = {}): MemoryServer {
  let opened = 0;
  let closed = 0;
  let connectError: unknown;
  seam.next = () => {
    opened += 1;
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
    const server = new Server(
      { name: 'memory-fake', version: '0.0.0' },
      { capabilities: { tools: {} } },
    );
    server.setRequestHandler('tools/list', async () => ({ tools: TOOLS }));
    server.setRequestHandler('tools/call', async (request) => {
      if (behaviour.stallCalls === true) return new Promise(() => {});
      const args = request.params.arguments ?? {};
      return { content: [{ type: 'text', text: `note:${String(args.path)}` }] };
    });
    serverSide.onclose = () => {
      closed += 1;
    };
    // A rejection here would otherwise be an unhandled one. It is recorded instead, and each
    // test that opens a connection asserts it stayed undefined.
    server.connect(serverSide).catch((error: unknown) => {
      connectError = error;
    });
    return clientSide;
  };
  return {
    opened: () => opened,
    closed: () => closed,
    connectError: () => connectError,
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
          timeoutMs: TIMEOUT_MS,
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
  seam.next = undefined;
  await fs.rm(root, { recursive: true, force: true });
});

const READ = { serverId: 'mem', tool: 'read_note', args: { path: 'a.md' } };

describe('callExternalTool over the in-memory transport', () => {
  it('lists and calls a granted tool, and closes the connection afterwards', async () => {
    const memory = memoryServer();
    const result = await callExternalTool(root, READ);
    expect(result).toMatchObject({ status: 'success' });
    expect(result.value?.content).toEqual([{ type: 'text', text: 'note:a.md' }]);
    expect(memory.opened()).toBe(1);
    await new Promise((resolve) => setImmediate(resolve));
    expect(memory.closed()).toBe(memory.opened());
    expect(memory.connectError()).toBeUndefined();
  });

  it('refuses a tool the project did not grant before any connection is made', async () => {
    const memory = memoryServer();
    const result = await callExternalTool(root, { ...READ, tool: 'delete_all' });
    expect(result).toMatchObject({ status: 'denied', reason: 'not_granted' });
    expect(memory.opened()).toBe(0);
  });

  it('does not dispatch a state-changing call that has no approval', async () => {
    const memory = memoryServer();
    const result = await callExternalTool(root, {
      serverId: 'mem',
      tool: 'write_note',
      args: { path: 'a.md', text: 'x' },
    });
    expect(result).toMatchObject({ status: 'needs_approval', reason: 'approval_required' });
    expect(memory.opened()).toBe(0);
  });

  it('ends a call the server never answers as a timeout, within the bound, and closes the connection', async () => {
    const memory = memoryServer({ stallCalls: true });
    const t0 = Date.now();
    const result = await callExternalTool(root, READ);
    expect(result).toMatchObject({ status: 'timeout', reason: 'timeout' });
    // The call must fire at the timeout it was configured with, not before it and not long
    // after it: the lower bound catches a timeout that resolves instantly, and the upper
    // bound allows connect, listing, and close around the stalled call itself.
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeGreaterThanOrEqual(TIMEOUT_MS - 250);
    expect(elapsed).toBeLessThan(TIMEOUT_MS * 2);
    await new Promise((resolve) => setImmediate(resolve));
    expect(memory.closed()).toBe(memory.opened());
    expect(memory.connectError()).toBeUndefined();
  });
});
