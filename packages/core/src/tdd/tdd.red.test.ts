// SPEC §7.6 — no GREEN without RED, or a recorded exception.
//
// The exception is the one legal escape from the Red requirement: a
// human-approved, reasoned, journaled record on the task. Without it,
// green-before-red refuses exactly as before; with a qualifying red
// present, the exception is inert.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TddStepRecord } from './cycle.js';
import { TddSession } from './cycle.js';
import {
  hasCompleteChain,
  recordRedException,
  startFeatureRun,
} from '../workflows/feature-workflow.js';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import { readJournal } from '../workflows/journal.js';
import { exemptionPath } from '../elicitation/clarification.js';

const HUMAN = { kind: 'human', host: 'claude-code' } as const;

const VERIFIED = {
  taskId: 'TASK-001',
  command: ['node', 'check.js'],
  classification: null,
  reason: '',
};

const red = (): TddStepRecord => ({
  phase: 'red',
  status: 'failed',
  timestamp: '2026-01-01T00:00:00.000Z',
  verification: { ...VERIFIED, classification: 'assertion', reason: 'assertion failure' },
});

const green = (): TddStepRecord => ({
  phase: 'green',
  status: 'passed',
  timestamp: '2026-01-01T00:00:00.000Z',
  verification: VERIFIED,
});

const refactor = (): TddStepRecord => ({
  phase: 'refactor',
  status: 'passed',
  timestamp: '2026-01-01T00:00:00.000Z',
  verification: VERIFIED,
});

describe('no GREEN without RED (§7.6)', () => {
  it('the session refuses green before a failed red', () => {
    const session = new TddSession('TASK-001');
    const r = session.advance({ status: 'passed', evidence: 'unexpected pass' });
    expect(r.ok).toBe(false);
    expect(session.getCurrentPhase()).toBe('red');
  });

  it('a complete chain without an exception qualifies', () => {
    expect(hasCompleteChain([red(), green(), refactor()])).toBe(true);
  });

  it('green+refactor alone do not qualify without a recorded exception', () => {
    expect(hasCompleteChain([green(), refactor()])).toBe(false);
    expect(hasCompleteChain([green(), refactor()], true)).toBe(true);
  });

  it('an exception never replaces the green or refactor steps', () => {
    expect(hasCompleteChain([red()], true)).toBe(false);
    expect(hasCompleteChain([green()], true)).toBe(false);
  });

  it('a qualifying red makes the exception inert', () => {
    expect(hasCompleteChain([red(), green(), refactor()], true)).toBe(true);
  });
});

/** A feature with no elicitation record is gated; this fixture predates the gate, so a human exempts it. */
async function exemptFromClarification(root: string, featureId: string): Promise<void> {
  const file = exemptionPath(root, featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = {
    schemaVersion: 1,
    featureId,
    reason: 'fixture predates the gate',
    exemptedBy: 'human',
  };
  await fs.writeFile(file, JSON.stringify(body));
}

async function setupProject(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-red-exception-'));
  await exemptFromClarification(root, 'FEATURE-001');
  const script = path.join(root, 'check.js');
  await fs.writeFile(script, 'process.exit(0);\n');

  const aiKitDir = path.join(root, '.ai-kit');
  await fs.mkdir(aiKitDir, { recursive: true });
  await fs.writeFile(
    path.join(aiKitDir, 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'test-red-exception',
      stack: ['node-typescript'],
      commands: { test: [['node', script]] },
    }),
  );

  await scaffoldSpecification({
    id: 'FEATURE-001',
    title: 'Red exception',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });

  const planDir = path.join(root, 'docs', 'plans', 'FEATURE-001');
  await fs.mkdir(planDir, { recursive: true });
  await fs.writeFile(
    path.join(planDir, 'plan.json'),
    JSON.stringify(
      {
        featureId: 'FEATURE-001',
        tasks: [
          {
            id: 'TASK-001',
            description: 'Document-only task',
            acceptanceCriteria: ['TASK-001 works'],
            verification: { command: ['node', script], expectedStatus: 'passed' },
            dependencies: [],
            likelyFiles: ['docs/README.md'],
            estimatedScope: 's',
            risk: 'low',
          },
        ],
        edges: [],
        verticalSlices: [['TASK-001']],
      },
      null,
      2,
    ),
  );
  return root;
}

describe('recording a red exception', () => {
  it('records approver, reason, and timestamp on the task and journals it', async () => {
    const root = await setupProject();
    try {
      await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
      const r = await recordRedException({
        featureId: 'FEATURE-001',
        projectRoot: root,
        taskId: 'TASK-001',
        approvedBy: 'maintainer',
        reason: 'documentation-only task; no failing test can exist',
        actor: HUMAN,
      });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const exception = r.value.tasks['TASK-001']?.redExceptions?.[0];
      expect(exception?.approvedBy).toBe('maintainer');
      expect(exception?.reason).toContain('documentation-only');
      expect(exception?.recordedAt).toBeTruthy();

      const journal = await readJournal(root, 'FEATURE-001');
      expect(journal.ok).toBe(true);
      if (journal.ok) {
        expect(journal.value.some((e) => e.kind === 'red.exception')).toBe(true);
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('refuses an unapproved or unreasoned exception', async () => {
    const root = await setupProject();
    try {
      await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
      const unapproved = await recordRedException({
        featureId: 'FEATURE-001',
        projectRoot: root,
        taskId: 'TASK-001',
        approvedBy: '  ',
        reason: 'why',
      });
      expect(unapproved.ok).toBe(false);

      const unreasoned = await recordRedException({
        featureId: 'FEATURE-001',
        projectRoot: root,
        taskId: 'TASK-001',
        approvedBy: 'maintainer',
        reason: '',
      });
      expect(unreasoned.ok).toBe(false);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('refuses an unknown task or run', async () => {
    const root = await setupProject();
    try {
      const missingRun = await recordRedException({
        featureId: 'FEATURE-404',
        projectRoot: root,
        taskId: 'TASK-001',
        approvedBy: 'maintainer',
        reason: 'why',
        actor: HUMAN,
      });
      expect(missingRun.ok).toBe(false);

      await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
      const missingTask = await recordRedException({
        featureId: 'FEATURE-001',
        projectRoot: root,
        taskId: 'TASK-404',
        approvedBy: 'maintainer',
        reason: 'why',
        actor: HUMAN,
      });
      expect(missingTask).toMatchObject({ ok: false, error: { message: "Unknown task 'TASK-404' in feature run FEATURE-001" } });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('refuses inherited keys as task ids and leaves Object.prototype alone', async () => {
    const root = await setupProject();
    try {
      await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
      for (const taskId of ['__proto__', 'constructor', 'toString']) {
        const r = await recordRedException({
          featureId: 'FEATURE-001',
          projectRoot: root,
          taskId,
          approvedBy: 'maintainer',
          reason: 'why',
          actor: HUMAN,
        });
        expect(r).toMatchObject({ ok: false, error: { message: `Unknown task '${taskId}' in feature run FEATURE-001` } });
      }
      expect(Object.hasOwn(Object.prototype, 'redExceptions')).toBe(false);
      const journal = await readJournal(root, 'FEATURE-001');
      expect(journal.ok && journal.value.some((e) => e.kind === 'red.exception')).toBe(false);
    } finally {
      delete (Object.prototype as { redExceptions?: unknown }).redExceptions;
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('KIT-028 a red exception needs a human actor (fail closed)', () => {
  const cases = [
    { name: 'no actor', actor: undefined },
    { name: 'an agent', actor: { kind: 'agent', host: 'claude-code' } as const },
    { name: 'the kit', actor: { kind: 'kit' } as const },
  ];
  for (const c of cases) {
    it(`refuses ${c.name} and records nothing`, async () => {
      const root = await setupProject();
      try {
        await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
        const r = await recordRedException({
          featureId: 'FEATURE-001',
          projectRoot: root,
          taskId: 'TASK-001',
          approvedBy: 'maintainer',
          reason: 'documentation-only task; no failing test can exist',
          ...(c.actor ? { actor: c.actor } : {}),
        });
        expect(r.ok).toBe(false);
        if (!r.ok) {
          expect(r.error.message).toContain('human actor');
          expect(r.error.message).toContain('kit_approve_red_exception');
        }

        const state = JSON.parse(
          await fs.readFile(
            path.join(root, '.ai-kit', 'state', 'feature-runs', 'FEATURE-001.json'),
            'utf8',
          ),
        ) as { tasks: Record<string, { redExceptions?: unknown[] }> };
        expect(state.tasks['TASK-001']?.redExceptions ?? []).toHaveLength(0);
        const journal = await readJournal(root, 'FEATURE-001');
        if (journal.ok) expect(journal.value.some((e) => e.kind === 'red.exception')).toBe(false);
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    });
  }
});
