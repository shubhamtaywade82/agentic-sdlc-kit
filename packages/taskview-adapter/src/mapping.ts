// packages/taskview-adapter/src/mapping.ts
//
// Authority split (see the ecosystem architecture doc): TaskView owns planning
// facts such as title, note, priority, assignees, and sprint. The Kit owns
// work identity, routing, evidence, and completion verdicts. These pure
// functions translate between the two without writing either side.

import {
  KitCompletionVerdictSchema,
  WorkOutcomeSchema,
  WorkRequestSchema,
  type KitCompletionVerdict,
  type WorkOutcome,
  type WorkRequest,
} from '@agentic-sdlc-kit/contracts';
import type { TaskViewTask, TaskViewTaskPatch } from './schemas.js';

export const TASKVIEW_WORK_ITEM_PREFIX = 'taskview';
const MAX_TEXT_LENGTH = 50_000;
const MAX_ATTACHMENT_LENGTH = 20_000;

export interface TaskToWorkRequestOptions {
  readonly repositories?: readonly string[];
  readonly recordedAt?: string;
}

/** Stable cross-repo identity for a TaskView task; one request per TaskView task. */
export function taskViewWorkItemId(task: Pick<TaskViewTask, 'goalId' | 'id'>): string {
  return `${TASKVIEW_WORK_ITEM_PREFIX}:goal:${task.goalId}:task:${task.id}`;
}

function isoDate(value: string): string | null {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function recordedAtOf(task: TaskViewTask, override: string | undefined): string {
  if (override !== undefined) {
    const parsed = isoDate(override);
    if (parsed === null) throw new Error('recordedAt must be a valid date');
    return parsed;
  }
  return (task.dateCreation ? isoDate(task.dateCreation) : null) ?? new Date().toISOString();
}

function requestText(task: TaskViewTask): string {
  const description = (task.description ?? '').trim();
  if (description.length > 0) return description.slice(0, MAX_TEXT_LENGTH);
  return `TaskView task #${task.id}`;
}

function requestAttachments(task: TaskViewTask): string[] {
  const note = (task.note ?? '').trim();
  return note.length > 0 ? [note.slice(0, MAX_ATTACHMENT_LENGTH)] : [];
}

/** Map a TaskView task to a validated Kit WorkRequest. Read-only on both sides. */
export function taskViewTaskToWorkRequest(
  task: TaskViewTask,
  options: TaskToWorkRequestOptions = {},
): WorkRequest {
  const workItemId = taskViewWorkItemId(task);
  return WorkRequestSchema.parse({
    schemaVersion: 1,
    id: workItemId,
    text: requestText(task),
    attachments: requestAttachments(task),
    scope: {
      repositories: [...(options.repositories ?? [])],
      paths: [],
      workItemIds: [workItemId],
    },
    constraints: { requiredStandards: [] },
    recordedAt: recordedAtOf(task, options.recordedAt),
  });
}

function outcomeMarker(outcome: WorkOutcome): string {
  return `[kit-outcome:${outcome.requestId}:${outcome.recordedAt}]`;
}

/** Human-readable, idempotent note appended to the TaskView task for one Kit outcome. */
export function outcomeNote(outcome: WorkOutcome): string {
  const supporting = outcome.evidence.filter((record) => record.supportsCompletion).length;
  return [
    outcomeMarker(outcome),
    `Kit outcome for ${outcome.requestId}: ${outcome.status} (${outcome.kind}, maturity ${outcome.maturity}).`,
    `Evidence: ${outcome.evidence.length} record(s), ${supporting} supporting completion.`,
    ...outcome.limitations.map((limitation) => `Limitation: ${limitation}`),
  ].join('\n');
}

function appendMarkedNote(existing: string | null | undefined, note: string): string {
  const current = existing ?? '';
  const marker = note.split('\n')[0] ?? note;
  if (current.includes(marker)) return current;
  return current.trim().length === 0 ? note : `${current}\n\n${note}`;
}

/**
 * Map a Kit WorkOutcome to a TaskView patch. Only a `completed` outcome marks
 * the task complete; partial, failed, and abandoned outcomes reopen it. The
 * caller decides whether the task is linked to a governed Kit run.
 */
export function taskViewTaskToPatch(task: TaskViewTask, outcome: WorkOutcome): TaskViewTaskPatch {
  const parsed = WorkOutcomeSchema.parse(outcome);
  return {
    id: task.id,
    complete: parsed.status === 'completed',
    note: appendMarkedNote(task.note, outcomeNote(parsed)),
  };
}

/** Human-readable, idempotent note for one governed Kit completion verdict. */
export function verdictNote(verdict: KitCompletionVerdict): string {
  const marker = `[kit-verdict:${verdict.runId}:${verdict.computedAt}]`;
  return [
    marker,
    `Kit completion verdict for run ${verdict.runId}: ${verdict.verdict}.`,
    `Reason: ${verdict.reason}`,
    `Acceptance criteria: ${verdict.acceptanceCriteriaHash}`,
    `Evidence ledger: ${verdict.evidenceLedgerHash}`,
    `Code state: ${verdict.codeStateHash}`,
  ].join('\n');
}

/**
 * Project a governed Kit verdict into TaskView. `task.complete` is a derived
 * read model: only an `approved` verdict marks it complete; rejected and
 * pending verdicts leave it open. TaskView edits never change the verdict.
 */
export function completionVerdictToTaskViewPatch(
  task: TaskViewTask,
  verdict: KitCompletionVerdict,
): TaskViewTaskPatch {
  const parsed = KitCompletionVerdictSchema.parse(verdict);
  return {
    id: task.id,
    complete: parsed.verdict === 'approved',
    note: appendMarkedNote(task.note, verdictNote(parsed)),
  };
}
