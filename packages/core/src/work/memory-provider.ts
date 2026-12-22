// packages/core/src/work/memory-provider.ts
//
// Universal work orchestration — memory provider.
//
// A thin wrapper around MemoryPort that provides a clean interface
// for the orchestration pipeline. Handles graceful degradation when
// the port is unavailable (MEM-018/MEM-019 not yet complete).

import type { MemoryPort, MemoryQuery } from '@agentic-sdlc-kit/contracts';
import type { MemoryReference } from '@agentic-sdlc-kit/contracts';

export interface MemoryProviderResult {
  readonly references: MemoryReference[];
  readonly limitations: string[];
  readonly available: boolean;
}

/**
 * Query memory through a MemoryPort and convert results to
 * MemoryReference entries for WorkContext.
 */
export async function queryMemory(
  port: MemoryPort | null,
  query: string,
  namespace?: string,
): Promise<MemoryProviderResult> {
  if (!port) {
    return {
      references: [],
      limitations: [
        'Shared memory (agent-memory-kit) is not integrated yet (MEM-018, MEM-019 open): nothing is recalled across sessions.',
      ],
      available: false,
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

    return { references, limitations: [], available: true };
  } catch {
    return {
      references: [],
      limitations: ['Memory port query failed; no memory recalled.'],
      available: false,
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
