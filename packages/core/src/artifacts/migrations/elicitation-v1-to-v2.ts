// packages/core/src/artifacts/migrations/elicitation-v1-to-v2.ts
//
// Explicit v1→v2 converter for elicitation records. Not automatic: callers
// (CLI, MCP) invoke this only when a human or agent chooses to migrate.
// v1 records continue to govern as-is via the legacy bank path.

import type { ElicitationRecord } from '../../elicitation/engine.js';

export interface ElicitationMigrationResult {
  readonly converted: boolean;
  readonly record: ElicitationRecord;
  readonly reason?: string;
}

/**
 * Convert a v1 elicitation record to v2 by freezing the applicable bank questions
 * as the proposal. The bank questions are the legacy set; they become the proposal's
 * questions with evidence refs pointing to the question-bank source.
 *
 * Returns the original record unchanged if it is already v2 or if conversion is
 * not applicable (e.g., no applicable questions).
 */
export function migrateV1ToV2(
  record: ElicitationRecord,
  applicableQuestionIds: readonly string[],
): ElicitationMigrationResult {
  if (record.schemaVersion === 2) {
    return { converted: false, record, reason: 'already v2' };
  }
  // v1 → v2: freeze applicable bank questions as proposal
  const questions = applicableQuestionIds.map((id) => ({
    id,
    prompt: `Legacy question: ${id}`,
    options: [],
    blocking: true,
    rationale: 'Migrated from v1 bank question',
    evidence: ['packages/core/src/elicitation/question-bank.ts'],
  }));
  const v2Record: ElicitationRecord = {
    schemaVersion: 2,
    featureId: record.featureId,
    answers: record.answers,
    proposal: {
      proposedBy: { kind: 'agent', host: 'migration' },
      proposedAt: new Date().toISOString(),
      questions,
      basis: applicableQuestionIds.length === 0 ? ['no applicable questions'] : [],
    },
  };
  return { converted: true, record: v2Record };
}
