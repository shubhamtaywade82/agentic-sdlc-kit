// packages/core/src/workflows/journal-reconciliation.test.ts
//
// WF-01(b): finalize refuses completion when a qualifying state record
// has no journal phase.recorded counterpart.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { appendJournalEvent } from './journal.js';
import { reconcileStateWithJournal } from './journal-reconciliation.js';
import type { FeatureRunState, TaskRunState } from './tdd-run-store.js';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-reconcile-'));
}

function completedTask(taskId: string): TaskRunState {
  return {
    taskId,
    phase: 'completed',
    records: [
      { phase: 'red', status: 'failed', timestamp: '2026-01-01T00:00:00.000Z' },
      { phase: 'green', status: 'passed', timestamp: '2026-01-01T00:01:00.000Z' },
      { phase: 'refactor', status: 'passed', timestamp: '2026-01-01T00:02:00.000Z' },
    ],
  };
}

function stateWith(...tasks: TaskRunState[]): FeatureRunState {
  const tasksRec: Record<string, TaskRunState> = {};
  for (const t of tasks) tasksRec[t.taskId] = t;
  return {
    schemaVersion: 2,
    featureId: 'FEATURE-001',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:03:00.000Z',
    tasks: tasksRec,
  };
}

async function journalAllPhases(root: string, taskId: string): Promise<void> {
  await appendJournalEvent(root, {
    featureId: 'FEATURE-001',
    taskId,
    kind: 'phase.recorded',
    actor: { kind: 'human' },
    payload: { phase: 'red', status: 'failed' },
  });
  await appendJournalEvent(root, {
    featureId: 'FEATURE-001',
    taskId,
    kind: 'phase.recorded',
    actor: { kind: 'human' },
    payload: { phase: 'green', status: 'passed' },
  });
  await appendJournalEvent(root, {
    featureId: 'FEATURE-001',
    taskId,
    kind: 'phase.recorded',
    actor: { kind: 'human' },
    payload: { phase: 'refactor', status: 'passed' },
  });
}

describe('reconcileStateWithJournal (WF-01b)', () => {
  it('an honest run passes: every qualifying record has its journal counterpart', async () => {
    const root = await tempRoot();
    try {
      await journalAllPhases(root, 'TASK-001');
      const res = await reconcileStateWithJournal(root, 'FEATURE-001', stateWith(completedTask('TASK-001')));
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.blocking).toHaveLength(0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a forged state chain (journal never saw the phases) is refused', async () => {
    const root = await tempRoot();
    try {
      // Hand-written state, NO journal at all for the phases.
      const res = await reconcileStateWithJournal(root, 'FEATURE-001', stateWith(completedTask('TASK-001')));
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.blocking.length).toBeGreaterThanOrEqual(1);
      expect(res.value.blocking[0]?.kind).toBe('journal-unreadable');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a truncated journal (some phases missing) is refused per missing record', async () => {
    const root = await tempRoot();
    try {
      // Journal has only red; the state claims a full RGR chain.
      await appendJournalEvent(root, {
        featureId: 'FEATURE-001',
        taskId: 'TASK-001',
        kind: 'phase.recorded',
        actor: { kind: 'human' },
        payload: { phase: 'red', status: 'failed' },
      });
      const res = await reconcileStateWithJournal(root, 'FEATURE-001', stateWith(completedTask('TASK-001')));
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.blocking).toHaveLength(2); // green + refactor unconfirmed
      expect(res.value.blocking[0]?.phase).toBe('green');
      expect(res.value.blocking[0]?.kind).toBe('missing-journal-event');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('rejected attempts in the state do not require journal counterparts', async () => {
    const root = await tempRoot();
    try {
      await journalAllPhases(root, 'TASK-001');
      const task = completedTask('TASK-001');
      // A rejected red (compilation failure) sits in the history: it is
      // not a QUALIFYING record, so no journal event is required.
      task.records.splice(1, 0, {
        phase: 'red',
        status: 'failed',
        timestamp: '2026-01-01T00:00:30.000Z',
        verification: undefined,
      });
      const res = await reconcileStateWithJournal(root, 'FEATURE-001', stateWith(task));
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.blocking).toHaveLength(0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('only completed tasks are reconciled; an in-flight task is out of scope', async () => {
    const root = await tempRoot();
    try {
      const inFlight: TaskRunState = {
        taskId: 'TASK-002',
        phase: 'green',
        records: [{ phase: 'red', status: 'failed', timestamp: '2026-01-01T00:00:00.000Z' }],
      };
      // No journal events at all — in-flight tasks are not completion claims.
      const res = await reconcileStateWithJournal(root, 'FEATURE-001', stateWith(inFlight));
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.blocking).toHaveLength(0);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
