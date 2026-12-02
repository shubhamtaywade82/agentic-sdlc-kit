// packages/cli/src/application/external-mcp/client-manager.ts
//
// Opens one connection to one configured server for one call, and always closes it. A
// connection that outlived its call would keep a process running that no execution record
// covers. The connect timeout is enforced here: the v2 client's connect() takes no timeout.

import { Client } from '@modelcontextprotocol/client';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../version.js';
import { stdioTransportFor } from './transport/stdio.js';

/** Raised when the server could not be started or connected, before any tool was called. */
export class ConnectError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'connect failed');
    this.name = 'ConnectError';
  }
}

async function connectWithin(
  client: Client,
  server: ExternalMcpServer,
  projectRoot: string,
): Promise<void> {
  const transport = stdioTransportFor(server, projectRoot);
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('connect timed out')), server.timeoutMs);
  });
  try {
    await Promise.race([client.connect(transport), expired]);
  } catch (err) {
    await client.close().catch(() => undefined);
    throw new ConnectError(err);
  } finally {
    clearTimeout(timer);
  }
}

export async function withConnectedClient<T>(
  server: ExternalMcpServer,
  projectRoot: string,
  use: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client(
    { name: 'agentic-sdlc-kit', version: VERSION },
    { versionNegotiation: { mode: server.protocol } },
  );
  await connectWithin(client, server, projectRoot);
  try {
    return await use(client);
  } finally {
    await client.close().catch(() => undefined);
  }
}
