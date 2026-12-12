// tests/fixtures.ts — schema-valid snapshots for the pane tests. Values are
// fixture data, never presented as a live session.
import type { DashboardSnapshot, RunSnapshot } from '../src/snapshot/types';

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
  },
  journal: {
    status: 'ok',
    eventCount: 12,
    anchor: 'match',
    lastEventKind: 'phase.recorded',
    lastEventAt: '2026-12-12T10:00:00.000Z',
  },
};

export function snapshotFixture(overrides: Partial<DashboardSnapshot> = {}): DashboardSnapshot {
  return {
    schemaVersion: 1,
    generatedAt: '2026-12-12T10:00:01.000Z',
    repository: {
      status: 'ok',
      root: '/work/agentic-sdlc-kit',
      branch: 'feature/authentication',
      headSha: '0123456789abcdef0123456789abcdef01234567',
    },
    runs: { status: 'ok', items: [RUN] },
    ...overrides,
  };
}
