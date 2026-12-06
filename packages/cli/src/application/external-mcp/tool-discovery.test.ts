// The listing reader as pure functions. A listing page is untrusted input: the SDK usually
// validates the wire, but the kit does not bet its policy on that, so every malformed page
// is pinned here as a ListingInvalidError the broker records as `listing_invalid`.
import { describe, expect, it } from 'vitest';
import type { Client, Tool } from '@modelcontextprotocol/client';
import { argumentsDoNotFit, listOfferedTools, ListingInvalidError } from './tool-discovery.js';

const SCHEMA = {
  type: 'object',
  properties: { path: { type: 'string' } },
  required: ['path'],
  additionalProperties: false,
};

const READ_NOTE: Tool = { name: 'read_note', inputSchema: SCHEMA };

/** A client whose listTools returns the pages the test sets, one per call, with the bound applied. */
function clientReturning(pages: unknown[]): Client {
  let at = 0;
  return {
    listTools: async () => {
      const page = pages[Math.min(at, pages.length - 1)];
      at += 1;
      return page;
    },
  } as unknown as Client;
}

const rejectsAsInvalid = async (page: unknown): Promise<void> => {
  await expect(listOfferedTools(clientReturning([page]), 1500)).rejects.toBeInstanceOf(
    ListingInvalidError,
  );
};

describe('listOfferedTools: pages that read', () => {
  it('collects the named tools of one page', async () => {
    const tools = await listOfferedTools(clientReturning([{ tools: [READ_NOTE] }]), 1500);
    expect(tools).toEqual([READ_NOTE]);
  });

  it('follows a string cursor to the page that ends the listing', async () => {
    const pages = [
      { tools: [READ_NOTE], nextCursor: 'page-2' },
      { tools: [{ name: 'env_probe', inputSchema: { type: 'object' } }] },
    ];
    const tools = await listOfferedTools(clientReturning(pages), 1500);
    expect(tools.map((t) => t.name)).toEqual(['read_note', 'env_probe']);
  });

  it('accepts a tool whose schema declares no required keys and no closed set', async () => {
    const tools = await listOfferedTools(
      clientReturning([{ tools: [{ name: 'env_probe', inputSchema: { type: 'object' } }] }]),
      1500,
    );
    expect(tools).toHaveLength(1);
  });
});

describe('listOfferedTools: pages that do not hold the shape', () => {
  it('rejects a page whose tools is not an array', async () => {
    await rejectsAsInvalid({ tools: 'nope' });
    await rejectsAsInvalid({ tools: null });
    await rejectsAsInvalid({});
  });

  it('rejects a tool entry with no name, a non-string name, or no object schema', async () => {
    await rejectsAsInvalid({ tools: [{}] });
    await rejectsAsInvalid({ tools: [{ name: 7, inputSchema: SCHEMA }] });
    await rejectsAsInvalid({ tools: [{ name: 'x', inputSchema: null }] });
    await rejectsAsInvalid({ tools: [{ name: 'x' }] });
    await rejectsAsInvalid({ tools: [{ name: 'x', inputSchema: ['nope'] }] });
  });

  it('rejects a nextCursor that is not a string, since the listing cannot be followed', async () => {
    await rejectsAsInvalid({ tools: [READ_NOTE], nextCursor: 42 });
  });

  it('rejects an empty nextCursor up front, rather than paging to the cap on it', async () => {
    // A server that answers '' forever would otherwise spend all twenty page round trips
    // before the same listing_invalid is recorded.
    await rejectsAsInvalid({ tools: [READ_NOTE], nextCursor: '' });
  });

  it('rejects a listing whose total entries pass the cap, before the list is used', async () => {
    const page = () => ({
      tools: Array.from({ length: 600 }, (_, i) => ({
        name: `t${i}`,
        inputSchema: { type: 'object' },
      })),
      nextCursor: 'more',
    });
    await expect(listOfferedTools(clientReturning([page(), page()]), 1500)).rejects.toThrow(
      'exceeded 1000 listed tools',
    );
  });

  it('rejects a listing whose retained bytes pass the cap, though each page is under it', async () => {
    // Two entries of ~600 KB each: one page is under the 1 MiB bound, the two together are not.
    // A count cap alone admits this, because the entries are few but their names are not.
    const big = (name: string) => ({ name, inputSchema: { type: 'object' } });
    const pages = [
      { tools: [big('a'.repeat(600_000))], nextCursor: 'more' },
      { tools: [big('b'.repeat(600_000))] },
    ];
    await expect(listOfferedTools(clientReturning(pages), 1500)).rejects.toThrow(
      'exceeded 1048576 listed bytes',
    );
  });

  it('rejects a listing that pages forever, rather than reading it as no tools', async () => {
    const looping = { tools: [READ_NOTE], nextCursor: 'again' };
    await expect(listOfferedTools(clientReturning([looping]), 1500)).rejects.toThrow(
      'exceeded 20 pages',
    );
  });

  it('rejects a page that is not an object', async () => {
    await rejectsAsInvalid(null);
    await rejectsAsInvalid('nope');
  });
});

describe('argumentsDoNotFit: the declared shape', () => {
  it('rejects arguments that miss a required key', () => {
    expect(argumentsDoNotFit(READ_NOTE, {})).toBe(true);
  });

  it('accepts arguments that carry the required keys', () => {
    expect(argumentsDoNotFit(READ_NOTE, { path: 'a.md' })).toBe(false);
  });

  it('rejects a key the closed schema forbids, and admits every key when the set is open', () => {
    expect(argumentsDoNotFit(READ_NOTE, { path: 'a.md', extra: 1 })).toBe(true);
    const open: Tool = { name: 'env_probe', inputSchema: { type: 'object' } };
    expect(argumentsDoNotFit(open, { any: 'key' })).toBe(false);
  });
});
