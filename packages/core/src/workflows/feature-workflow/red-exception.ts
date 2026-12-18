// packages/core/src/workflows/feature-workflow/red-exception.ts
//
// Human-approved exception to the Red requirement (SPEC §7.6). The exception is appended to the task
// state (never rewritten) and journaled, so the audit can see who authorized what, and when.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import {
  loadFeatureRunState,
  saveFeatureRunState,
  type FeatureRunState,
  type RedException,
  type TaskRunState,
} from '../tdd-run-store.js';
import { journal, unknownTaskRefusal } from './context.js';
import type { RedExceptionRequest } from './types.js';

/**
 * Approver and reason are mandatory: an unrecorded exception is a silent pass, which the gate refuses.
 */
function exceptionFieldRefusal(opts: RedExceptionRequest): Result<never> | null {
  if (opts.approvedBy.trim() === '' || opts.reason.trim() === '') {
    return {
      ok: false,
      error: Errors.contractInvalid(
        'A red exception requires a non-empty approver and reason (SPEC §7.6) — ' +
          `an unrecorded exception is a silent pass, which the gate refuses`,
      ),
    };
  }
  return null;
}

function appendRedException(
  state: FeatureRunState,
  task: TaskRunState,
  opts: RedExceptionRequest,
): RedException {
  const exception: RedException = {
    approvedBy: opts.approvedBy,
    reason: opts.reason,
    recordedAt: new Date().toISOString(),
  };
  task.redExceptions = [...(task.redExceptions ?? []), exception];
  state.updatedAt = exception.recordedAt;
  return exception;
}

export async function recordRedException(opts: RedExceptionRequest): Promise<Result<FeatureRunState>> {
  const refusal = exceptionFieldRefusal(opts);
  if (refusal) return refusal;

  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = state.tasks[opts.taskId];
  if (!task) return unknownTaskRefusal(opts.featureId, opts.taskId);

  const exception = appendRedException(state, task, opts);
  await saveFeatureRunState(opts.projectRoot, state);
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: 'red.exception',
    actor: opts.actor ?? { kind: 'human' },
    payload: {
      approvedBy: exception.approvedBy,
      reason: exception.reason,
      recordedAt: exception.recordedAt,
      authorization: opts.authorization ?? null,
    },
  });
  return { ok: true, value: state };
}
