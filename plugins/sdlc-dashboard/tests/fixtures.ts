// tests/fixtures.ts — schema-valid v2 snapshots for the pane tests. Values are
// fixture data, never presented as a live session.
import type {
  CheckSnapshot, DashboardSnapshot, JournalEventItem, RunSnapshot, TaskSnapshot,
} from '../src/snapshot/types';

export const HEAD = '0123456789abcdef0123456789abcdef01234567';
export const FINGERPRINT = 'd41d8cd98f00b204e9800998ecf8427e8c2f4a0b1c3e5d7f9a2b4c6d8e0f1a2b';

export function checkFixture(overrides: Partial<CheckSnapshot> = {}): CheckSnapshot {
  return {
    phase: 'green',
    status: 'passed',
    gate: 'satisfied',
    verdict: 'PASS',
    command: ['npm', 'test', '--', 'TASK-004'],
    exit: { kind: 'zero' },
    reason: null,
    timestamp: '2026-12-12T09:59:00.000Z',
    freshness: 'fresh',
    headSha: HEAD,
    diffFingerprint: FINGERPRINT,
    evidenceRef: 'FEATURE-014.json#record=1',
    ...overrides,
  };
}

export function taskFixture(id: string, overrides: Partial<TaskSnapshot> = {}): TaskSnapshot {
  return {
    id,
    description: `work for ${id}`,
    dependencies: [],
    blockedBy: [],
    state: 'pending',
    phase: null,
    reason: null,
    active: false,
    checks: [],
    ...overrides,
  };
}

const RED_FAILED = checkFixture({
  phase: 'red',
  status: 'failed',
  verdict: 'FAIL',
  exit: { kind: 'nonzero', classification: 'test-failure' },
  evidenceRef: 'FEATURE-014.json#record=0',
});

export const TASK_DONE = taskFixture('TASK-001', {
  description: 'Parse the plan',
  state: 'verified',
  phase: 'completed',
  checks: [
    RED_FAILED,
    checkFixture({ evidenceRef: 'FEATURE-014.json#record=1' }),
    checkFixture({ phase: 'refactor', evidenceRef: 'FEATURE-014.json#record=2' }),
  ],
});

export const TASK_ACTIVE = taskFixture('TASK-004', {
  description: 'Add the retry policy',
  dependencies: ['TASK-001'],
  state: 'running',
  phase: 'green',
  active: true,
  checks: [checkFixture({ ...RED_FAILED, evidenceRef: 'FEATURE-014.json#record=3' })],
});

export const TASK_WAITING = taskFixture('TASK-005', {
  description: 'Wire the kill switch',
  dependencies: ['TASK-004'],
  blockedBy: ['TASK-004'],
});

export const RUN_EVENTS: readonly JournalEventItem[] = [
  { seq: 11, ts: '2026-12-12T09:57:30.000Z', kind: 'phase.recorded', actorKind: 'kit', taskId: 'TASK-004', hash: 'b'.repeat(64) },
  { seq: 12, ts: '2026-12-12T10:00:00.000Z', kind: 'phase.recorded', actorKind: 'kit', taskId: 'TASK-004', hash: 'c'.repeat(64) },
];

export const RUN: RunSnapshot = {
  featureId: 'FEATURE-014',
  status: 'in_progress',
  requiredAction: 'task.green',
  taskId: 'TASK-004',
  phase: 'green',
  nextInvocation: 'kit feature FEATURE-014 green TASK-004',
  blockingQuestions: [],
  tasks: {
    status: 'ok',
    counts: { total: 9, completed: 4, running: 1, pending: 4 },
    items: [TASK_DONE, TASK_ACTIVE, TASK_WAITING],
  },
  checkpoint: { status: 'ok', savedAt: '2026-12-12T10:00:00.000Z', inSync: true },
  journal: {
    status: 'ok',
    eventCount: 12,
    anchor: 'match',
    lastEventKind: 'phase.recorded',
    lastEventAt: '2026-12-12T10:00:00.000Z',
  },
  events: { status: 'ok', items: RUN_EVENTS },
  governance: { status: 'ok', items: [] },
};

export function snapshotFixture(overrides: Partial<DashboardSnapshot> = {}): DashboardSnapshot {
  return {
    schemaVersion: 2,
    generatedAt: '2026-12-12T10:00:01.000Z',
    repository: { status: 'ok', root: '/work/agentic-sdlc-kit', branch: 'feature/authentication', headSha: HEAD },
    runs: { status: 'ok', items: [RUN] },
    reviews: { status: 'ok', items: [] },
    ...overrides,
  };
}
