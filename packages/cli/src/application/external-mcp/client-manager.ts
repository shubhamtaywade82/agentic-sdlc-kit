// packages/cli/src/application/external-mcp/client-manager.ts
//
// Opens one connection to one configured server for one call, and always closes it. A
// connection that outlived its call would keep a process running that no execution record
// covers. The connect timeout is enforced here, because the v2 connect() takes no timeout of
// its own. Every close is bounded, so a close that hangs cannot hang the call waiting on it.

import { Client } from '@modelcontextprotocol/client';
import type { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../version.js';
import { stdioTransportFor } from './transport/stdio.js';

const CLOSE_GRACE_MS = 5_000;

/** Raised when the server could not be started or connected, before any tool was called. */
export class ConnectError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'connect failed');
    this.name = 'ConnectError';
  }
}

/** Waits for a close to finish, but no longer than the grace period. */
async function settle(closing: Promise<unknown>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const bound = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, CLOSE_GRACE_MS);
  });
  try {
    await Promise.race([
      closing.then(
        () => undefined,
        () => undefined,
      ),
      bound,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function connectWithin(
  client: Client,
  transport: StdioClientTransport,
  timeoutMs: number,
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('connect timed out')), timeoutMs);
  });
  try {
    await Promise.race([client.connect(transport), expired]);
  } catch (err) {
    // connect() may still be pending. Closing the transport is what ends the child process,
    // so the transport is closed directly rather than relying on the client to do it.
    await settle(transport.close());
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
  await connectWithin(client, stdioTransportFor(server, projectRoot), server.timeoutMs);
  try {
    return await use(client);
  } finally {
    await settle(client.close());
  }
}
