// packages/core/src/work/memory-discovery.test.ts

import { describe, expect, it } from 'vitest';
import type { MemoryPort, MemoryQuery, MemoryRecord } from '@agentic-sdlc-kit/contracts';
import { discoverMemory } from './memory-discovery.js';
import { queryMemory } from './memory-provider.js';

function record(overrides: Partial<MemoryRecord> = {}): MemoryRecord {
  return {
    id: 'mem-1',
    summary: 'Rails authentication belongs in the controller boundary',
    created_at: '2026-12-20T10:00:00Z',
    review_status: 'pending',
    ...overrides,
  };
}

function portOf(recall: (q: MemoryQuery) => Promise<MemoryRecord[]>): MemoryPort {
  return { recall, commit: async () => undefined };
}

describe('discoverMemory', () => {
  it('degrades with a limitation when no memory port is supplied', async () => {
    const result = await discoverMemory(null, 'explain auth');

    expect(result.references).toEqual([]);
    expect(result.limitations).toHaveLength(1);
    expect(result.limitations[0]).toMatchObject({
      id: 'mem-unavailable',
      type: 'unavailable-capability',
      impact: 'minor',
      degradable: true,
    });
  });

  it('maps review status to a memory reference type', async () => {
    const port = portOf(async () => [
      record({ id: 'a', review_status: 'accepted', summary: 'Accepted pattern' }),
      record({ id: 'r', review_status: 'rejected', summary: 'Rejected approach' }),
      record({ id: 'p', review_status: 'pending', summary: 'Pending observation' }),
    ]);

    const result = await discoverMemory(port, 'auth');

    expect(result.limitations).toEqual([]);
    expect(result.references.map((ref) => ref.type)).toEqual(['pattern', 'lesson', 'observation']);
    expect(result.references[0]).toMatchObject({
      id: 'a',
      title: 'Accepted pattern',
      source: 'agent-memory-kit',
    });
  });

  it('passes the query and namespace to the port', async () => {
    const queries: MemoryQuery[] = [];
    const port = portOf(async (q) => {
      queries.push(q);
      return [];
    });

    await discoverMemory(port, 'fix login', 'project-a');

    expect(queries).toEqual([{ query: 'fix login', namespace: 'project-a' }]);
  });

  it('degrades with a limitation when the port throws', async () => {
    const port = portOf(async () => {
      throw new Error('database unavailable');
    });

    const result = await discoverMemory(port, 'auth');

    expect(result.references).toEqual([]);
    expect(result.limitations[0]).toMatchObject({ id: 'mem-error', degradable: true });
  });
});

describe('queryMemory', () => {
  it('reports unavailable without a port', async () => {
    const result = await queryMemory(null, 'auth');

    expect(result.available).toBe(false);
    expect(result.references).toEqual([]);
    expect(result.limitations).toHaveLength(1);
  });

  it('reports the records when the port answers', async () => {
    const port = portOf(async () => [record({ review_status: 'accepted' })]);

    const result = await queryMemory(port, 'auth');

    expect(result.available).toBe(true);
    expect(result.limitations).toEqual([]);
    expect(result.references[0]?.type).toBe('pattern');
  });
});
