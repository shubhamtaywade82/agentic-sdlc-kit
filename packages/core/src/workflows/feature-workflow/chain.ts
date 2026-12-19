// packages/core/src/workflows/feature-workflow/chain.ts
//
// Evidence-chain predicates. Completion is gated on a complete chain per task; these
// functions decide whether persisted records establish one.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import type { StoryKind } from '@agentic-sdlc-kit/contracts';
import type { TddStepRecord } from '../../tdd/cycle.js';
import type { TaskRunState } from '../tdd-run-store.js';
import { isCompleteChainFor } from '../workflow-policy/index.js';

/**
 * A complete chain depends on the story kind (ADR-0041). The rule lives in the workflow policy
 * (KIT-025); this is the completion gate's name for it.
 */
export function hasCompleteChain(
  records: readonly TddStepRecord[],
  redException = false,
  storyKind?: StoryKind,
): boolean {
  return isCompleteChainFor(storyKind, records, redException);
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
