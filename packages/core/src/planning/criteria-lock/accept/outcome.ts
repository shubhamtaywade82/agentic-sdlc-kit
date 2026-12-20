// packages/core/src/planning/criteria-lock/accept/outcome.ts
//
// Builds the report for each outcome that needs no write: no-op and preview.

import type { Result } from '@agentic-sdlc-kit/contracts';
import { buildCriteriaLock } from '../model.js';
import type { AcceptCriteriaReport, AcceptOutcome, AcceptState } from './types.js';

/** Fields are written in the order the --json output prints them; do not reorder. */
export function reportFor(
  state: AcceptState,
  outcome: AcceptOutcome,
): Result<AcceptCriteriaReport> {
  return {
    ok: true,
    value: {
      featureId: state.featureId,
      drift: state.drift,
      report: state.report,
      previousLockHash: outcome.previousLockHash,
      lockHash: outcome.lockHash,
      preview: outcome.preview,
      noOp: outcome.noOp,
      anchorRepaired: outcome.anchorRepaired,
    },
  };
}

/** Consistent lock, journal anchor already recorded: nothing to do. */
export function noOpOutcome(state: AcceptState, preview: boolean): Result<AcceptCriteriaReport> {
  return reportFor(state, {
    previousLockHash: state.existing.lockHash,
    lockHash: state.existing.lockHash,
    preview,
    noOp: true,
    anchorRepaired: false,
  });
}

/** Preview: report the hash a real acceptance would write, without writing. */
export function previewOutcome(state: AcceptState): Result<AcceptCriteriaReport> {
  const wouldLock = buildCriteriaLock(state.featureId, state.plan, { kind: 'human' });
  return reportFor(state, {
    previousLockHash: state.existing.lockHash,
    lockHash: wouldLock.lockHash,
    preview: true,
    noOp: false,
    anchorRepaired: false,
  });
}
