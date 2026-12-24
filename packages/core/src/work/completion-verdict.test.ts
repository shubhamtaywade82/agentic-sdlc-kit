// packages/core/src/work/completion-verdict.test.ts

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CriteriaLockSchema,
  type CriteriaLock,
  KitCompletionVerdictSchema,
} from '@agentic-sdlc-kit/contracts';
import { computeKitCompletionVerdict } from './completion-verdict.js';
import {
  saveFeatureRunState,
  type FeatureRunState,
  type TaskTddPhase,
} from '../workflows/tdd-run-store.js';
import { appendJournalEvent } from '../workflows/journal/append.js';
import { writeCriteriaLock } from '../planning/criteria-lock/io.js';
import { criteriaLockPath } from '../planning/criteria-lock/paths.js';
import { journalAnchorPath } from '../workflows/journal/paths.js';

const FEATURE_ID = 'FEATURE-TEST';
const ROOTS: string[] = [];

afterEach(async () => {
  await Promise.allSettled(ROOTS.splice(0).map((r) => fs.rm(r, { recursive: true, force: true })));
});

async function makeFixture(
  taskPhase: TaskTddPhase = 'completed',
): Promise<{ root: string; eventHash: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-completion-verdict-'));
  ROOTS.push(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'src', 'app.ts'), 'export const x = 1;\n');

  const state: FeatureRunState = {
    schemaVersion: 2,
    featureId: FEATURE_ID,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tasks: {
      'TASK-001': { taskId: 'TASK-001', phase: taskPhase, records: [] },
    },
  };
  await saveFeatureRunState(root, state);

  const appended = await appendJournalEvent(root, {
    featureId: FEATURE_ID,
    kind: 'workflow.started',
    actor: { kind: 'kit' },
    payload: {},
  });
  if (!appended.ok) throw new Error(appended.error.message);

  const lock: CriteriaLock = {
    schemaVersion: 1,
    featureId: FEATURE_ID,
    lockedAt: '2026-01-01T00:00:00.000Z',
    lockedBy: { kind: 'human' },
    entries: [{ taskId: 'TASK-001', criteria: ['works'], criteriaHash: 'a'.repeat(64) }],
    lockHash: 'a'.repeat(64),
  };
  // Sanity-check the literal against the schema.
  if (!CriteriaLockSchema.safeParse(lock).success) throw new Error('invalid lock fixture');
  const written = await writeCriteriaLock(root, lock);
  if (!written.ok) throw new Error(written.error.message);

  return { root, eventHash: appended.value.hash };
}

describe('computeKitCompletionVerdict', () => {
  it('approves a complete run with schema-valid hashes', async () => {
    const { root, eventHash } = await makeFixture();
    const verdict = await computeKitCompletionVerdict({ projectRoot: root, featureId: FEATURE_ID });
    expect(KitCompletionVerdictSchema.safeParse(verdict).success).toBe(true);
    expect(verdict.verdict).toBe('approved');
    expect(verdict.acceptanceCriteriaHash).toBe('a'.repeat(64));
    expect(verdict.evidenceLedgerHash).toBe(eventHash);
    expect(verdict.codeStateHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('changes codeStateHash when a file changes', async () => {
    const { root } = await makeFixture();
    const before = await computeKitCompletionVerdict({ projectRoot: root, featureId: FEATURE_ID });
    await fs.appendFile(path.join(root, 'src', 'app.ts'), '// edit\n');
    const after = await computeKitCompletionVerdict({ projectRoot: root, featureId: FEATURE_ID });
    expect(KitCompletionVerdictSchema.safeParse(before).success).toBe(true);
    expect(KitCompletionVerdictSchema.safeParse(after).success).toBe(true);
    expect(before.codeStateHash).not.toBe(after.codeStateHash);
  });

  it('is pending while a task is not completed', async () => {
    const { root } = await makeFixture('red');
    const verdict = await computeKitCompletionVerdict({ projectRoot: root, featureId: FEATURE_ID });
    expect(KitCompletionVerdictSchema.safeParse(verdict).success).toBe(true);
    expect(verdict.verdict).toBe('pending');
  });

  it('rejects an unknown feature id', async () => {
    const { root } = await makeFixture();
    const verdict = await computeKitCompletionVerdict({
      projectRoot: root,
      featureId: 'FEATURE-NOPE',
    });
    expect(KitCompletionVerdictSchema.safeParse(verdict).success).toBe(true);
    expect(verdict.verdict).toBe('rejected');
  });

  it('rejects a journal without a tail anchor', async () => {
    const { root } = await makeFixture();
    await fs.rm(journalAnchorPath(root, FEATURE_ID));
    const verdict = await computeKitCompletionVerdict({ projectRoot: root, featureId: FEATURE_ID });
    expect(KitCompletionVerdictSchema.safeParse(verdict).success).toBe(true);
    expect(verdict.verdict).toBe('rejected');
    expect(verdict.reason).toMatch(/anchor/i);
  });

  it('rejects a run without a criteria lock', async () => {
    const { root } = await makeFixture();
    await fs.rm(criteriaLockPath(root, FEATURE_ID));
    const verdict = await computeKitCompletionVerdict({ projectRoot: root, featureId: FEATURE_ID });
    expect(KitCompletionVerdictSchema.safeParse(verdict).success).toBe(true);
    expect(verdict.verdict).toBe('rejected');
    expect(verdict.reason).toMatch(/criteria lock/i);
  });
});
