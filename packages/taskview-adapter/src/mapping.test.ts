import { describe, expect, it } from 'vitest';
import type { KitCompletionVerdict, WorkOutcome } from '@agentic-sdlc-kit/contracts';
import {
  completionVerdictToTaskViewPatch,
  outcomeNote,
  taskViewTaskToPatch,
  taskViewTaskToWorkRequest,
  taskViewWorkItemId,
} from './mapping.js';
import type { TaskViewTask } from './schemas.js';

const task: TaskViewTask = {
  id: 42,
  goalId: 7,
  description: 'Fix crash when saving an empty form',
  note: 'Stack trace:\nTypeError at save.ts:18',
  complete: false,
  priorityId: 2,
  tags: [1, 3],
  assignedUsers: [10],
  dateCreation: '2026-12-20T09:30:00.000Z',
  subtasks: [],
};

const outcome: WorkOutcome = {
  schemaVersion: 1,
  requestId: 'taskview:goal:7:task:42',
  kind: 'fix',
  status: 'completed',
  maturity: 'validated',
  verification: 'regression-test',
  evidence: [
    {
      id: 'ev-1',
      type: 'test-run',
      subject: 'pnpm test',
      result: 'PASS',
      supportsCompletion: true,
      limitations: [],
      recordedAt: '2026-12-25T10:00:00.000Z',
    },
  ],
  limitations: [],
  recordedAt: '2026-12-25T10:00:05.000Z',
};

describe('taskViewTaskToWorkRequest', () => {
  it('maps a TaskView task to a deterministic Kit WorkRequest', () => {
    const request = taskViewTaskToWorkRequest(task, {
      repositories: ['agentic-sdlc-kit'],
      recordedAt: '2026-12-25T00:00:00.000Z',
    });

    expect(request.id).toBe('taskview:goal:7:task:42');
    expect(taskViewWorkItemId(task)).toBe(request.id);
    expect(request.text).toBe('Fix crash when saving an empty form');
    expect(request.attachments).toEqual(['Stack trace:\nTypeError at save.ts:18']);
    expect(request.scope).toEqual({
      repositories: ['agentic-sdlc-kit'],
      paths: [],
      workItemIds: ['taskview:goal:7:task:42'],
    });
    expect(request.recordedAt).toBe('2026-12-25T00:00:00.000Z');
  });

  it('uses the task creation time when no recordedAt is supplied', () => {
    const request = taskViewTaskToWorkRequest(task);
    expect(request.recordedAt).toBe('2026-12-20T09:30:00.000Z');
  });

  it('falls back to a stable title and no attachments for an empty task', () => {
    const empty: TaskViewTask = {
      id: 5,
      goalId: 2,
      description: '   ',
      note: null,
      subtasks: [],
    };
    const request = taskViewTaskToWorkRequest(empty, {
      recordedAt: '2026-12-25T00:00:00.000Z',
    });
    expect(request.text).toBe('TaskView task #5');
    expect(request.attachments).toEqual([]);
  });

  it('handles a task whose description and note are absent', () => {
    const sparse: TaskViewTask = { id: 9, goalId: 3, subtasks: [] };
    const request = taskViewTaskToWorkRequest(sparse, {
      recordedAt: '2026-12-25T00:00:00.000Z',
    });
    expect(request.text).toBe('TaskView task #9');
    expect(request.attachments).toEqual([]);
  });

  it('rejects an invalid explicit recordedAt instead of substituting the clock', () => {
    expect(() => taskViewTaskToWorkRequest(task, { recordedAt: 'not-a-date' })).toThrow(
      'recordedAt must be a valid date',
    );
  });
});

describe('taskViewTaskToPatch', () => {
  it('marks the task complete only for a completed outcome', () => {
    const patch = taskViewTaskToPatch(task, outcome);
    expect(patch.id).toBe(42);
    expect(patch.complete).toBe(true);
    expect(patch.note).toContain('[kit-outcome:taskview:goal:7:task:42:2026-12-25T10:00:05.000Z]');
    expect(patch.note).toContain('Kit outcome for taskview:goal:7:task:42: completed');
    expect(patch.note).toContain('Evidence: 1 record(s), 1 supporting completion.');
    expect(patch.note?.startsWith(task.note ?? '')).toBe(true);
  });

  it('reopens the task for failed, partial, and abandoned outcomes', () => {
    for (const status of ['failed', 'partially-completed', 'abandoned'] as const) {
      const patch = taskViewTaskToPatch({ ...task, complete: true }, { ...outcome, status });
      expect(patch.complete).toBe(false);
    }
  });

  it('does not duplicate the outcome note when applied twice', () => {
    const first = taskViewTaskToPatch(task, outcome);
    const second = taskViewTaskToPatch({ ...task, note: first.note }, outcome);
    expect(second.note).toBe(first.note);
  });

  it('writes limitations into the TaskView note', () => {
    const note = outcomeNote({ ...outcome, limitations: ['live model not exercised'] });
    expect(note).toContain('Limitation: live model not exercised');
  });
});

const verdict: KitCompletionVerdict = {
  schemaVersion: 1,
  runId: 'feature-42',
  acceptanceCriteriaHash: 'a'.repeat(64),
  evidenceLedgerHash: 'b'.repeat(64),
  codeStateHash: 'c'.repeat(64),
  verdict: 'approved',
  reason: 'all acceptance criteria verified',
  computedAt: '2026-12-25T11:00:00.000Z',
};

describe('completionVerdictToTaskViewPatch', () => {
  it('marks the task complete only when the governed verdict is approved', () => {
    const patch = completionVerdictToTaskViewPatch(task, verdict);
    expect(patch.id).toBe(42);
    expect(patch.complete).toBe(true);
    expect(patch.note).toContain('[kit-verdict:feature-42:2026-12-25T11:00:00.000Z]');
    expect(patch.note).toContain('Kit completion verdict for run feature-42: approved.');
    expect(patch.note).toContain(`Acceptance criteria: ${verdict.acceptanceCriteriaHash}`);
    expect(patch.note?.startsWith(task.note ?? '')).toBe(true);
  });

  it('leaves the task open for rejected and pending verdicts', () => {
    for (const status of ['rejected', 'pending'] as const) {
      const patch = completionVerdictToTaskViewPatch(
        { ...task, complete: true },
        { ...verdict, verdict: status },
      );
      expect(patch.complete).toBe(false);
    }
  });

  it('does not duplicate the verdict note when applied twice', () => {
    const first = completionVerdictToTaskViewPatch(task, verdict);
    const second = completionVerdictToTaskViewPatch({ ...task, note: first.note }, verdict);
    expect(second.note).toBe(first.note);
  });
});
