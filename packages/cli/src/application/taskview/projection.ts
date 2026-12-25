// packages/cli/src/application/taskview/projection.ts
//
// Pure projection derivation and API error classification: turns one
// authoritative Kit WorkOutcome into the derived TaskView patch and decides
// whether TaskView already matches it. Also translates recorded job results
// into worker-visible attempt outcomes. No state writes or network I/O here.

import type { WorkOutcome } from '@agentic-sdlc-kit/contracts';
import {
  TaskViewApiError,
  outcomeNote,
  taskViewTaskToPatch,
  type TaskViewTask,
  type TaskViewTaskPatch,
} from '@agentic-sdlc-kit/taskview-adapter';
import type { JobRecordResult } from './outbox.js';

export interface DesiredProjection {
  readonly marker: string;
  readonly complete: boolean;
  readonly markerPresent: boolean;
  readonly completeMatches: boolean;
  readonly alreadyApplied: boolean;
  readonly patch: TaskViewTaskPatch;
}

/** Compute the derived TaskView patch and whether TaskView already matches it. */
export function desiredProjection(task: TaskViewTask, outcome: WorkOutcome): DesiredProjection {
  const note = outcomeNote(outcome);
  const marker = note.split('\n')[0] ?? note;
  const patch = taskViewTaskToPatch(task, outcome);
  const complete = patch.complete === true;
  const markerPresent = (task.note ?? '').includes(marker);
  const completeMatches = (task.complete ?? false) === complete;
  return {
    marker,
    complete,
    markerPresent,
    completeMatches,
    alreadyApplied: markerPresent && completeMatches,
    patch,
  };
}

export type JobAttemptOutcome =
  | 'succeeded'
  | 'retry-scheduled'
  | 'dead-lettered'
  | 'cancelled'
  | 'superseded';

export interface JobAttemptResult {
  readonly outcome: JobAttemptOutcome;
  readonly skipped: boolean;
}

/** Translate a recorded job result into the worker-visible attempt outcome. */
export function attemptFromRecord(record: JobRecordResult, skipped: boolean): JobAttemptResult {
  if (!record.recorded) return { outcome: 'superseded', skipped: false };
  switch (record.job?.status) {
    case 'succeeded':
      return { outcome: 'succeeded', skipped };
    case 'pending':
      return { outcome: 'retry-scheduled', skipped: false };
    case 'dead-letter':
      return { outcome: 'dead-lettered', skipped: false };
    case 'cancelled':
      return { outcome: 'cancelled', skipped: false };
    case 'superseded':
      return { outcome: 'superseded', skipped: false };
    default:
      return { outcome: 'superseded', skipped: false };
  }
}

export interface ProjectOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly now?: Date;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly lockWaitMs?: number;
}

export function isTaskViewNotFound(error: unknown): boolean {
  return error instanceof TaskViewApiError && error.status === 404;
}

export function projectionErrorMessage(error: unknown): string {
  if (error instanceof TaskViewApiError) return error.message;
  if (error instanceof SyntaxError) return 'TaskView API returned a malformed response';
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return 'TaskView request timed out';
  }
  return 'TaskView request failed';
}
