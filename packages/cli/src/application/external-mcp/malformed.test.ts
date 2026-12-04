// The broker against a client whose listing and call results do not hold the protocol's
// shape. The SDK validates the wire, but the kit does not bet its policy on the SDK's schema,
// so these tests drive the broker's own normalisation directly: the client-manager connection
// is replaced, in this file only, by a seam that hands the broker whatever the test sets.
// Each test asserts the ledger recorded the true cause, not an internal_error.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Client } from '@modelcontextprotocol/client';
import { callExternalTool, EXECUTION_LOG_PATH, SERVER_CONFIG_PATH } from './index.js';
import type * as ClientManager from './client-manager.js';

const seam = vi.hoisted(() => ({ client: undefined as unknown as Client }));

vi.mock('./client-manager.js', async (importOriginal) => ({
  ...(await importOriginal<typeof ClientManager>()),
  withConnectedClient: async <T>(
    _server: unknown,
    _root: unknown,
    use: (client: Client) => Promise<T>,
  ): Promise<T> => use(seam.client),
}));

const SCHEMA = {
  type: 'object',
  properties: { path: { type: 'string' } },
  required: ['path'],
  additionalProperties: false,
};

const READ_NOTE = { name: 'read_note', inputSchema: SCHEMA };

/** A client that answers with exactly what the test set, so malformed data reaches the broker. */
function clientAnswering(listing: unknown, callResult: unknown): Client {
  return {
    listTools: async () => listing,
    callTool: async () => callResult,
  } as unknown as Client;
}

let root: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ext-malformed-'));
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, SERVER_CONFIG_PATH),
    JSON.stringify({
      schemaVersion: 1,
      servers: [
        {
          id: 'mem',
          command: 'unused-because-the-client-is-a-seam',
          timeoutMs: 1500,
          maxOutputBytes: 4096,
          tools: [{ name: 'read_note', capability: 'repository.read' }],
        },
      ],
    }),
  );
});

afterEach(async () => {
  seam.client = undefined as unknown as Client;
  await fs.rm(root, { recursive: true, force: true });
});

const READ = { serverId: 'mem', tool: 'read_note', args: { path: 'a.md' } };

async function records(): Promise<Array<Record<string, unknown>>> {
  const text = await fs.readFile(path.join(root, EXECUTION_LOG_PATH), 'utf8').catch(() => '');
  return text.trim() === ''
    ? []
    : text
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
}

describe('callExternalTool against a client that returns malformed data', () => {
  it('ends a listing whose tools is not an array as listing_invalid, a failure not a crash', async () => {
    seam.client = clientAnswering({ tools: 'nope' }, {});
    const result = await callExternalTool(root, READ);
    expect(result).toMatchObject({ status: 'failed', reason: 'listing_invalid' });
    expect((await records()).map((r) => r.status)).toEqual(['started', 'failed']);
  });

  it('ends a listing whose tool entry has no readable name or schema as listing_invalid', async () => {
    seam.client = clientAnswering({ tools: [{ inputSchema: SCHEMA }] }, {});
    const result = await callExternalTool(root, READ);
    expect(result).toMatchObject({ status: 'failed', reason: 'listing_invalid' });
  });

  it('ends a result whose content is not an array as result_malformed, not an empty success', async () => {
    seam.client = clientAnswering({ tools: [READ_NOTE] }, { content: 'nope' });
    const result = await callExternalTool(root, READ);
    expect(result).toMatchObject({ status: 'failed', reason: 'result_malformed' });
    expect(result.value).toBeUndefined();
    expect((await records()).map((r) => r.status)).toEqual(['started', 'failed']);
  });

  it('ends a result with no content at all as result_malformed', async () => {
    seam.client = clientAnswering({ tools: [READ_NOTE] }, {});
    const result = await callExternalTool(root, READ);
    expect(result).toMatchObject({ status: 'failed', reason: 'result_malformed' });
  });
});
