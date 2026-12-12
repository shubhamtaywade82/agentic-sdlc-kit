// packages/core/src/workflows/run-state-integrity.ts
//
// The run state is the authority for phase decisions, so every reader
// (authoritative file or checkpoint) verifies the same shape and record
// chains before any gate sees it (WF-01a).

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { verifyRecordChain } from '../tdd/record-chain.js';
import type { FeatureRunState } from './tdd-run-store.js';

export function verifyRunStateChains(
  state: FeatureRunState,
  featureId: string,
  where: string,
): Result<true> {
  for (const [id, task] of Object.entries(state.tasks)) {
    if (typeof task !== 'object' || task === null || !Array.isArray(task.records)) {
      return {
        ok: false,
        error: Errors.contractInvalid(
          `Corrupted feature run state at ${where}: task '${id}' records missing`,
        ),
      };
    }
    const chain = verifyRecordChain(task.records);
    if (chain.status === 'broken') {
      return {
        ok: false,
        error: Errors.contractInvalid(
          `Feature run state for ${featureId} fails its record-chain verification ` +
            `(task ${id}, record ${chain.firstBrokenIndex ?? '?'}): the evidence records ` +
            `were modified, spliced, or reordered after they were written — refusing to ` +
            `run on tampered phase evidence (WF-01)`,
        ),
      };
    }
  }
  return { ok: true, value: true };
}
