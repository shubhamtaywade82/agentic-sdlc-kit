// packages/core/src/work/memory-discovery.ts
//
// Universal work orchestration — memory discovery.
//
// Queries a MemoryPort for relevant memory records and converts them
// to MemoryReference entries for the WorkContext. Gracefully degrades
// when memory is unavailable (returns empty + limitation).

import type { MemoryPort, MemoryQuery } from '@agentic-sdlc-kit/contracts';
import type { MemoryReference, ContextLimitation } from '@agentic-sdlc-kit/contracts';

export interface MemoryDiscoveryResult {
  readonly references: MemoryReference[];
  readonly limitations: ContextLimitation[];
}

/**
 * Discover relevant memory for a work request.
 *
 * Queries the memory port with the request text and converts results
 * to MemoryReference entries. If the port is unavailable or fails,
 * returns empty references with a limitation (graceful degradation).
 */
export async function discoverMemory(
  port: MemoryPort | null,
  query: string,
  namespace?: string,
): Promise<MemoryDiscoveryResult> {
  if (!port) {
    return {
      references: [],
      limitations: [
        {
          id: 'mem-unavailable',
          type: 'unavailable-capability',
          description:
            'Shared memory (agent-memory-kit) is not integrated yet (MEM-018, MEM-019 open): nothing is recalled across sessions.',
          impact: 'minor',
          degradable: true,
        },
      ],
    };
  }

  try {
    const q: MemoryQuery = { query, namespace };
    const records = await port.recall(q);

    const references: MemoryReference[] = records.map((r) => ({
      id: r.id,
      type: mapReviewStatus(r.review_status),
      title: r.summary,
      source: 'agent-memory-kit',
      relevance: `Memory record: ${r.summary.slice(0, 80)}`,
    }));

    return { references, limitations: [] };
  } catch {
    return {
      references: [],
      limitations: [
        {
          id: 'mem-error',
          type: 'unavailable-capability',
          description: 'Memory port query failed; no memory recalled.',
          impact: 'minor',
          degradable: true,
        },
      ],
    };
  }
}

function mapReviewStatus(status: string): MemoryReference['type'] {
  switch (status) {
    case 'accepted':
      return 'pattern';
    case 'rejected':
      return 'lesson';
    default:
      return 'observation';
  }
}
