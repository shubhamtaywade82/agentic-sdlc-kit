// packages/core/src/workflows/feature-workflow/chain.ts
//
// Evidence-chain predicates. Completion is gated on a complete chain per task; these
// functions decide whether persisted records establish one.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import type { StoryKind } from '@agentic-sdlc-kit/contracts';
import type { TddStepRecord } from '../../tdd/cycle.js';
import type { TaskRunState } from '../tdd-run-store.js';

/**
 * A complete chain depends on the story kind (ADR-0041).
 *
 * - refactor: Baseline(passed) then Refactor(passed) — no artificial Red.
 * - others:   Red(failed, classified `assertion`) then Green(passed) then
 *             Refactor(passed), or, with a recorded human-approved exception
 *             (SPEC §7.6), Green then Refactor.
 *
 * Legacy plans without a storyKind keep the existing feature behavior.
 */
export function hasCompleteChain(
  records: readonly TddStepRecord[],
  redException = false,
  storyKind?: StoryKind,
): boolean {
  if (storyKind === 'refactor') {
    const isBaseline = (r: TddStepRecord): boolean =>
      r.phase === 'baseline' && r.status === 'passed' && r.verification !== undefined;
    const isPostRefactor = (r: TddStepRecord): boolean =>
      r.phase === 'refactor' && r.status === 'passed' && r.verification !== undefined && r.verification.classification === null;
    let sawBaseline = false;
    for (const r of records) {
      if (!sawBaseline) {
        if (isBaseline(r)) sawBaseline = true;
        continue;
      }
      if (isPostRefactor(r)) return true;
    }
    return false;
  }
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
