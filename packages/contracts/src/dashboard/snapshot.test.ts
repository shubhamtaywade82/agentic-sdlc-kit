// packages/contracts/src/dashboard/snapshot.test.ts

import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_SNAPSHOT_SCHEMA_VERSION,
  DashboardSnapshotSchema,
  RUN_EVENT_WINDOW,
} from './index.js';

const CHECK = {
  phase: 'refactor',
  status: 'passed',
  gate: 'satisfied',
  verdict: 'PASS',
  command: ['pnpm', 'test'],
  exit: { kind: 'zero' },
  reason: null,
  timestamp: '2026-12-12T10:00:00.000Z',
  freshness: 'fresh',
  headSha: '0'.repeat(40),
  diffFingerprint: 'sha256:abc',
  evidenceRef: 'docs/state/FEATURE-001.json#record=2',
};

const RUN = {
  featureId: 'FEATURE-001',
  status: 'in_progress',
  requiredAction: 'task.green',
  taskId: 'TASK-001',
  phase: 'green',
  nextInvocation: 'kit feature FEATURE-001 next',
  blockingQuestions: [],
  tasks: {
    status: 'ok',
    counts: { total: 1, completed: 0, running: 1, pending: 0 },
    items: [
      {
        id: 'TASK-001',
        description: 'Add the parser',
        dependencies: [],
        blockedBy: [],
        state: 'running',
        phase: 'green',
        reason: null,
        active: true,
        checks: [CHECK],
      },
    ],
  },
  checkpoint: { status: 'ok', savedAt: '2026-12-12T10:00:00.000Z', inSync: true },
  journal: {
    status: 'ok',
    eventCount: 3,
    anchor: 'match',
    lastEventKind: 'phase.recorded',
    lastEventAt: '2026-12-12T10:00:00.000Z',
  },
  events: {
    status: 'ok',
    items: [
      { seq: 2, ts: '2026-12-12T10:00:00.000Z', kind: 'phase.recorded', actorKind: 'kit', taskId: 'TASK-001', hash: 'h2' },
    ],
  },
  governance: { status: 'partial', reason: 'policy decisions are not persisted', items: [] },
};

const SNAPSHOT = {
  schemaVersion: DASHBOARD_SNAPSHOT_SCHEMA_VERSION,
  generatedAt: '2026-12-12T10:00:01.000Z',
  repository: { status: 'ok', root: '/repo', branch: 'main', headSha: '0'.repeat(40) },
  runs: { status: 'ok', items: [RUN] },
  reviews: { status: 'ok', items: [] },
};

describe('dashboard snapshot schema v2', () => {
  it('is version 2 and accepts a complete v2 snapshot', () => {
    expect(DASHBOARD_SNAPSHOT_SCHEMA_VERSION).toBe(2);
    expect(DashboardSnapshotSchema.safeParse(SNAPSHOT).success).toBe(true);
  });

  it('refuses a version 1 snapshot instead of reading it as current', () => {
    const v1 = { ...SNAPSHOT, schemaVersion: 1 };
    const result = DashboardSnapshotSchema.safeParse(v1);
    expect(result.success).toBe(false);
  });

  it('requires an explicit reviews section: a missing section is not an empty one', () => {
    const { reviews: _omitted, ...withoutReviews } = SNAPSHOT;
    expect(DashboardSnapshotSchema.safeParse(withoutReviews).success).toBe(false);
  });

  it('refuses a task state outside the five kit-derived states plus unknown', () => {
    const bad = structuredClone(SNAPSHOT);
    bad.runs.items[0]!.tasks.items[0]!.state = 'done' as never;
    expect(DashboardSnapshotSchema.safeParse(bad).success).toBe(false);
  });

  it('bounds the event feed to the event window', () => {
    expect(RUN_EVENT_WINDOW).toBe(20);
    const bad = structuredClone(SNAPSHOT);
    const item = RUN.events.items[0]!;
    bad.runs.items[0]!.events.items = Array.from({ length: RUN_EVENT_WINDOW + 1 }, (_, i) => ({ ...item, seq: i }));
    expect(DashboardSnapshotSchema.safeParse(bad).success).toBe(false);
  });

  it('keeps a check\'s exit status as a discriminated fact, never a number it does not have', () => {
    const bad = structuredClone(SNAPSHOT);
    bad.runs.items[0]!.tasks.items[0]!.checks[0]!.exit = { kind: 'nonzero' } as never;
    expect(DashboardSnapshotSchema.safeParse(bad).success).toBe(false);
  });
});
