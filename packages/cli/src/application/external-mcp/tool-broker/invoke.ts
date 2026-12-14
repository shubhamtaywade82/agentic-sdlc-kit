import type { Client } from '@modelcontextprotocol/client';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { ConnectError, withConnectedClient } from '../client-manager.js';
import { classifyFailure } from '../failure-classifier.js';
import { normalizeResult } from '../result-normalizer.js';
import { argumentsDoNotFit, ListingInvalidError, listOfferedTools } from '../tool-discovery.js';
import type { Outcome } from './types.js';

async function callWithin(
  client: Client,
  server: ExternalMcpServer,
  tool: string,
  args: Record<string, unknown>,
): Promise<Outcome> {
  const offered = await listOfferedTools(client, server.timeoutMs);
  const found = offered.find((t) => t.name === tool);
  if (found === undefined) return { status: 'failed', reason: 'tool_unavailable' };
  if (argumentsDoNotFit(found, args)) return { status: 'denied', reason: 'input_invalid' };
  const result = await client.callTool(
    { name: tool, arguments: args },
    { timeout: server.timeoutMs },
  );
  const normalized = normalizeResult(result, server.maxOutputBytes);
  if (!normalized.ok) return { status: 'failed', reason: normalized.reason };
  return { status: 'success', value: normalized.value, outputHash: normalized.outputHash };
}

export async function invoke(
  projectRoot: string,
  server: ExternalMcpServer,
  tool: string,
  args: Record<string, unknown>,
): Promise<Outcome> {
  try {
    return await withConnectedClient(server, projectRoot, (client) =>
      callWithin(client, server, tool, args),
    );
  } catch (err) {
    if (err instanceof ConnectError) return { status: 'failed', reason: 'start_failed' };
    // A listing that is not the protocol's shape is the server's behaviour, not a kit fault,
    // so it is named as one rather than falling to internal_error.
    if (err instanceof ListingInvalidError) return { status: 'failed', reason: 'listing_invalid' };
    return classifyFailure(err);
  }
}
