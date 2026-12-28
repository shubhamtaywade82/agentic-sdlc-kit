// packages/core/src/workflows/feature-workflow/red-exception.ts
//
// Approved exception to the Red requirement (SPEC §7.6): by the user, or by the kit in autonomous mode on
// cited evidence (ADR-0062). The exception is appended to the task state (never rewritten) and journaled,
// so the audit can see who authorized what, and when.

import { Errors, type JournalActor, type Result } from '@agentic-sdlc-kit/contracts';
import { automaticRefusal, decidesItself } from '../../approval/automatic.js';
import {
  loadFeatureRunState,
  ownTask,
  saveFeatureRunState,
  type FeatureRunState,
  type RedException,
  type TaskRunState,
} from '../tdd-run-store.js';
import { journal, unknownTaskRefusal } from './context.js';
import type { RedExceptionRequest } from './types.js';

export const AUTOMATIC_APPROVER = 'automatic (autonomous mode)';

/** A check that ran in the task's current phase and did not move it on is a failed check, never evidence. */
export function redExceptionBlockers(task: TaskRunState | undefined): string[] {
  const last = task?.records.filter((record) => record.strength === undefined).at(-1);
  if (task === undefined || last === undefined || last.phase !== task.phase) return [];
  return [`the last ${task.phase} check of ${task.taskId} did not pass its gate`];
}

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
    // The kit never signs with a person's name.
    approvedBy: opts.actor?.kind === 'kit' ? AUTOMATIC_APPROVER : opts.approvedBy,
    reason: opts.reason,
    recordedAt: new Date().toISOString(),
  };
  task.redExceptions = [...(task.redExceptions ?? []), exception];
  state.updatedAt = exception.recordedAt;
  return exception;
}

/**
 * KIT-028: waiving Red is a human decision (SPEC §7.6). A missing actor is refused like an agent or the
 * kit: the record must name a human, never default to one (fail closed).
 */
function humanActorOf(opts: RedExceptionRequest): Result<JournalActor> {
  if (opts.actor?.kind === 'human') return { ok: true, value: opts.actor };
  return {
    ok: false,
    error: Errors.verificationFailed(
      `A red exception for ${opts.featureId}/${opts.taskId} requires a human actor ` +
        `(got ${opts.actor ? `'${opts.actor.kind}'` : 'no actor'}) — nothing was recorded. ` +
        'Call the Kit tool `kit_approve_red_exception`, which asks the user in this session.',
    ),
  };
}

export async function recordRedException(opts: RedExceptionRequest): Promise<Result<FeatureRunState>> {
  const covered = opts.actor?.kind === 'kit' && decidesItself(opts.projectRoot, 'approve-red-exception');
  const automatic = covered ? opts.actor : undefined;
  const actor = automatic ? ({ ok: true, value: automatic } as const) : humanActorOf(opts);
  if (!actor.ok) return actor;
  const refusal = exceptionFieldRefusal(opts);
  if (refusal) return refusal;

  const stateRes = await loadFeatureRunState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  const task = ownTask(state, opts.taskId);
  if (!task) return unknownTaskRefusal(opts.featureId, opts.taskId);
  if (automatic) {
    const blockers = redExceptionBlockers(task);
    const unsupported = await automaticRefusal(opts.projectRoot, 'approve-red-exception', opts.authorization, blockers);
    if (unsupported) return unsupported;
  }

  const exception = appendRedException(state, task, opts);
  await saveFeatureRunState(opts.projectRoot, state);
  await journal(opts.projectRoot, {
    featureId: opts.featureId,
    taskId: opts.taskId,
    kind: 'red.exception',
    actor: actor.value,
    payload: {
      approvedBy: exception.approvedBy,
      reason: exception.reason,
      recordedAt: exception.recordedAt,
      authorization: opts.authorization ?? null,
    },
  });
  return { ok: true, value: state };
}
