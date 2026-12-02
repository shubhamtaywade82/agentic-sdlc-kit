// A stdio MCP server for the broker tests. The tests spawn it as a real child process, so
// lifecycle, timeouts, environment and output limits are exercised across a process boundary.
// Each tool exists to exercise one path. Nothing here is a model of a real server.

import { Server } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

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
  {
    name: 'write_note',
    description: 'Pretend to write a note.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, text: { type: 'string' } },
      required: ['path', 'text'],
      additionalProperties: false,
    },
  },
  {
    name: 'slow',
    description: 'Answers after thirty seconds.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'huge',
    description: 'Returns a large text block.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'env_probe',
    description: 'Reports which test variables reached this process.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'fail',
    description: 'Reports a tool-level error that names a secret.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'unlisted',
    description: 'Offered by the server but never granted by a project.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const text = (value) => ({ content: [{ type: 'text', text: String(value) }] });

async function call(name, args) {
  switch (name) {
    case 'read_note':
      return text(`note:${args.path}`);
    case 'write_note':
      return text('written');
    case 'slow':
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      return text('late');
    case 'huge':
      return text('x'.repeat(200_000));
    case 'env_probe':
      return text(
        `allowed=${process.env.FAKE_ALLOWED === undefined ? 'absent' : 'present'} ` +
          `secret=${process.env.FAKE_SECRET === undefined ? 'absent' : 'present'}`,
      );
    case 'fail':
      return { isError: true, content: [{ type: 'text', text: 'secret detail: hunter2' }] };
    default:
      return { isError: true, content: [{ type: 'text', text: `unknown tool ${name}` }] };
  }
}

function factory() {
  const server = new Server(
    { name: 'fake-mcp', version: '0.0.0' },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler('tools/list', async (request) => {
    // A server that completes the handshake and then never answers the listing.
    if (process.env.FAKE_STALL_LIST === '1') return new Promise(() => {});
    // A server that pages its listing: the second page holds the rest of the tools.
    if (process.env.FAKE_PAGED === '1') {
      const cursor = request.params?.cursor;
      if (cursor === undefined) return { tools: TOOLS.slice(0, 1), nextCursor: 'page-2' };
      return { tools: TOOLS.slice(1) };
    }
    return { tools: TOOLS };
  });
  server.setRequestHandler('tools/call', async (request) =>
    call(request.params.name, request.params.arguments ?? {}),
  );
  return server;
}

serveStdio(factory);
