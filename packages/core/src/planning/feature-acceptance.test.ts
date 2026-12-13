// packages/core/src/planning/feature-acceptance.test.ts
//
// `kit accept-changes` as one human decision (ADR-0033 + B-01). The criteria lock and the control
// pins are accepted together; either side may be absent for a legacy or not-yet-started feature;
// an agent moves neither; a feature with nothing to accept refuses instead of reporting success.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { JournalActor } from '@agentic-sdlc-kit/contracts';
import { acceptFeatureChanges } from './feature-acceptance.js';
import { ensureControlPins } from './control-pins.js';
import { ensureCriteriaLock } from './criteria-lock.js';
import { loadPlan } from './parser.js';
import { appendJournalEvent, readJournal } from '../workflows/journal.js';

const HUMAN: JournalActor = { kind: 'human' };
const AGENT: JournalActor = { kind: 'agent', host: 'claude-code' };
const FEATURE = 'FEATURE-001';
const ROOTS: string[] = [];

const TASK = {
  id: 'TASK-001',
  description: 'Implement TASK-001',
  acceptanceCriteria: ['TASK-001 works'],
  verification: { command: ['node', 'check.js'], expectedStatus: 'passed' },
  dependencies: [],
  likelyFiles: ['src/TASK-001.ts'],
  estimatedScope: 's',
  risk: 'low',
};

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

async function write(root: string, rel: string, content: string): Promise<void> {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

async function makeRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-feature-acceptance-'));
  ROOTS.push(root);
  await writePlan(root, TASK.verification.command);
  await write(root, `docs/specifications/features/${FEATURE}/SPEC.md`, '# Spec\n\nShips the thing.\n');
  await write(root, '.ai-kit/project.yml', 'schemaVersion: 1\nstack: [node]\n');
  return root;
}

/** Rewrites the plan. A changed verification command moves the plan pin but not the criteria lock. */
async function writePlan(root: string, command: readonly string[]): Promise<void> {
  const plan = {
    featureId: FEATURE,
    tasks: [{ ...TASK, verification: { command: [...command], expectedStatus: 'passed' } }],
    edges: [],
    verticalSlices: [[TASK.id]],
  };
  await write(root, `docs/plans/${FEATURE}/plan.json`, JSON.stringify(plan, null, 2));
}

async function startedRun(root: string): Promise<void> {
  const res = await appendJournalEvent(root, {
    featureId: FEATURE,
    kind: 'workflow.started',
    actor: HUMAN,
    payload: { taskCount: 1, executionOrder: [TASK.id] },
  });
  if (!res.ok) throw new Error(res.error.message);
}

async function lockCriteria(root: string): Promise<void> {
  const plan = await loadPlan(path.join(root, 'docs', 'plans', FEATURE));
  if (!plan.ok) throw new Error(plan.error.message);
  const res = await ensureCriteriaLock(root, FEATURE, plan.value.plan, HUMAN);
  if (!res.ok) throw new Error(res.error.message);
}

async function pin(root: string): Promise<void> {
  const res = await ensureControlPins(root, FEATURE, HUMAN);
  if (!res.ok) throw new Error(res.error.message);
}

async function controlAcceptedCount(root: string): Promise<number> {
  const journal = await readJournal(root, FEATURE);
  if (!journal.ok) throw new Error(journal.error.message);
  return journal.value.filter((e) => e.kind === 'control.accepted').length;
}

describe('acceptFeatureChanges', () => {
  it('refuses a feature with neither a criteria lock nor a run: nothing is there to accept', async () => {
    const root = await makeRoot();
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('no criteria lock exists');
  });

  it('accepts a criteria-only feature (lock, no run) without a control baseline', async () => {
    const root = await makeRoot();
    await lockCriteria(root);
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.criteria).not.toBeNull();
      expect(res.value.controlPlane).toBeNull();
    }
    expect(await controlAcceptedCount(root)).toBe(0);
  });

  it('pins a legacy run that has no criteria lock: the criteria side is null, all three artifacts are pinned', async () => {
    const root = await makeRoot();
    await startedRun(root);
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.criteria).toBeNull();
      expect(res.value.controlPlane?.changed).toEqual(['plan', 'spec', 'profile']);
      expect(res.value.controlPlane?.previous).toBeNull();
    }
    expect(await controlAcceptedCount(root)).toBe(1);
  });

  it('a plan edit on a pinned run moves only the plan pin when the criteria are unchanged', async () => {
    const root = await makeRoot();
    await lockCriteria(root);
    await pin(root);
    await startedRun(root);
    await writePlan(root, ['node', 'alt.js']);
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.controlPlane?.changed).toEqual(['plan']);
      expect(res.value.controlPlane?.noOp).toBe(false);
    }
    expect(await controlAcceptedCount(root)).toBe(1);
  });

  it('an agent moves the criteria side and the control side: neither is accepted', async () => {
    const root = await makeRoot();
    await lockCriteria(root);
    await pin(root);
    await startedRun(root);
    await writePlan(root, ['node', 'alt.js']);
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: AGENT });
    expect(res.ok).toBe(false);
    expect(await controlAcceptedCount(root)).toBe(0);
  });

  it('an agent cannot re-pin a legacy run with no criteria lock', async () => {
    const root = await makeRoot();
    await startedRun(root);
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: AGENT });
    expect(res.ok).toBe(false);
    expect(await controlAcceptedCount(root)).toBe(0);
  });

  it('preview reports the control drift and writes nothing', async () => {
    const root = await makeRoot();
    await pin(root);
    await startedRun(root);
    await writePlan(root, ['node', 'alt.js']);
    const before = await controlAcceptedCount(root);
    const res = await acceptFeatureChanges({
      projectRoot: root,
      featureId: FEATURE,
      actor: HUMAN,
      preview: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.controlPlane?.preview).toBe(true);
      expect(res.value.controlPlane?.changed).toEqual(['plan']);
    }
    expect(await controlAcceptedCount(root)).toBe(before);
  });

  it('a second acceptance over an unchanged baseline is a no-op', async () => {
    const root = await makeRoot();
    await pin(root);
    await startedRun(root);
    const res = await acceptFeatureChanges({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.controlPlane?.noOp).toBe(true);
    expect(await controlAcceptedCount(root)).toBe(0);
  });
});
