// packages/core/src/workflows/feature-workflow/chain.ts
//
// Evidence-chain predicates. Completion is gated on a complete chain per task; these
// functions decide whether persisted records establish one.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import type { TddStepRecord } from '../../tdd/cycle.js';
import type { TaskRunState } from '../tdd-run-store.js';

/**
 * A complete chain is Red(failed, classified `assertion`) then
 * Green(passed) then Refactor(passed), in order, each step verified by
 * the task's own verification command (ADR-0018 P1) — or, with a
 * recorded human-approved exception (SPEC §7.6), Green then Refactor:
 * the exception substitutes for the missing Red, never for the other
 * steps. Records written by the pre-v2 engine (no `verification`
 * metadata) do not count — their evidence is unclassified and therefore
 * cannot establish Red.
 */
export function hasCompleteChain(records: readonly TddStepRecord[], redException = false): boolean {
  const isQualifyingRed = (r: TddStepRecord): boolean =>
    r.phase === 'red' && r.status === 'failed' && r.verification?.classification === 'assertion';
  const isQualifyingPass = (r: TddStepRecord): boolean =>
    r.status === 'passed' && r.verification !== undefined && r.verification.classification === null;

  let expectRed = !redException;
  let stage: 'green' | 'refactor' = 'green';
  for (const r of records) {
    if (expectRed) {
      if (isQualifyingRed(r)) expectRed = false;
      continue;
    }
    if (r.phase === stage && isQualifyingPass(r)) {
      if (stage === 'green') stage = 'refactor';
      else return true;
    }
  }
  return false;
}

/** The task's latest recorded red exception, if any (SPEC §7.6). */
export function hasRedException(task: TaskRunState | undefined): boolean {
  return (task?.redExceptions?.length ?? 0) > 0;
}

export function tddEvidenceMissing(featureId: string, taskIds: readonly string[]): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `TDD evidence missing for ${featureId}: tasks [${taskIds.join(', ')}] ` +
        `lack a complete Red -> Green -> Refactor evidence chain. ` +
        `Drive the phases: kit feature ${featureId} start, then red/green/refactor per task.`,
    ),
  };
}
