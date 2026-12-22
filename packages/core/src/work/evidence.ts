// packages/core/src/work/evidence.ts
//
// Universal work orchestration — evidence collection.
//
// Builds and updates an EvidenceEnvelope from evidence records.
// Never fabricates evidence; always records limitations.

import type {
  EvidenceEnvelope,
  EvidenceRecord,
} from '@agentic-sdlc-kit/contracts';

export interface EvidenceUpdateInput {
  readonly requestId: string;
  readonly summary: string;
  readonly newRecords?: EvidenceRecord[];
  readonly verdict?: 'pass' | 'fail' | 'unknown' | null;
  readonly limitations?: string[];
  readonly approvalsObtained?: string[];
}

/**
 * Create a new EvidenceEnvelope for a work request.
 */
export function createEvidenceEnvelope(
  input: EvidenceUpdateInput,
): EvidenceEnvelope {
  const now = new Date().toISOString();

  return {
    schemaVersion: 1,
    requestId: input.requestId,
    records: input.newRecords ?? [],
    verdict: input.verdict ?? null,
    summary: input.summary,
    limitations: input.limitations ?? [],
    approvalsObtained: input.approvalsObtained ?? [],
    updatedAt: now,
  };
}

/**
 * Append evidence records to an existing envelope.
 */
export function appendEvidence(
  envelope: EvidenceEnvelope,
  records: EvidenceRecord[],
  summary?: string,
): EvidenceEnvelope {
  const now = new Date().toISOString();

  return {
    ...envelope,
    records: [...envelope.records, ...records],
    summary: summary ?? envelope.summary,
    updatedAt: now,
  };
}

/**
 * Set the final verdict on an evidence envelope.
 */
export function finalizeEvidence(
  envelope: EvidenceEnvelope,
  verdict: 'pass' | 'fail' | 'unknown',
  summary?: string,
  limitations?: string[],
): EvidenceEnvelope {
  const now = new Date().toISOString();

  return {
    ...envelope,
    verdict,
    summary: summary ?? envelope.summary,
    limitations: limitations ?? envelope.limitations,
    updatedAt: now,
  };
}
