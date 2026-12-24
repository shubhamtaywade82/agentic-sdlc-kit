// packages/core/src/planning/criteria-lock.test.ts
//
// Acceptance-criteria hash lock (PORT-1, ADR-0033): build, round-trip,
// drift, enforcement (including the journal cross-check), grooming
// idempotence, and the human-only acceptance path.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  CriteriaLockSchema,
  type ImplementationPlan,
  type JournalActor,
} from '@agentic-sdlc-kit/contracts';
import {
  acceptCriteriaChanges,
  buildCriteriaLock,
  checkPlanDirCriteriaLock,
  criteriaDiffLines,
  criteriaDriftReport,
  criteriaHashOf,
  criteriaLockPath,
  driftBetween,
  enforceCriteriaLock,
  ensureCriteriaLock,
  lockHashOf,
  readCriteriaLock,
  writeCriteriaLock,
} from './criteria-lock.js';
import { appendJournalEvent, readJournal } from '../workflows/journal.js';
import { loadPlan } from './parser.js';

const HUMAN: JournalActor = { kind: 'human' };
const AGENT: JournalActor = { kind: 'agent', host: 'claude-code' };
const ROOTS: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-criteria-lock-'));
  ROOTS.push(root);
  return root;
}

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

function planOf(featureId = 'FEATURE-001'): ImplementationPlan {
  return {
    featureId,
    tasks: [
      {
        id: 'TASK-001',
        description: 'First',
        acceptanceCriteria: ['TASK-001 works', 'TASK-001 is fast'],
        verification: { command: ['node', 'check.js'], expectedStatus: 'passed' },
        dependencies: [],
        likelyFiles: ['src/a.ts'],
        estimatedScope: 's',
        risk: 'low',
      },
      {
        id: 'TASK-002',
        description: 'Second',
        acceptanceCriteria: ['TASK-002 works'],
        verification: { command: ['node', 'check.js'], expectedStatus: 'passed' },
        dependencies: [],
        likelyFiles: ['src/b.ts'],
        estimatedScope: 's',
        risk: 'low',
      },
    ],
    edges: [],
    verticalSlices: [['TASK-001'], ['TASK-002']],
  };
}

/** Groom the way the feature workflow does: lock, then journal it. */
async function groom(
  root: string,
  plan: ImplementationPlan,
  actor: JournalActor = HUMAN,
): Promise<void> {
  const ensured = await ensureCriteriaLock(root, plan.featureId, plan, actor);
  if (!ensured.ok) throw new Error(`groom failed: ${ensured.error.message}`);
  if (ensured.value.created) {
    const appended = await appendJournalEvent(root, {
      featureId: plan.featureId,
      kind: 'criteria.locked',
      actor,
      payload: { lockHash: ensured.value.lock.lockHash, taskCount: ensured.value.lock.entries.length },
    });
    if (!appended.ok) throw new Error(`journal failed: ${appended.error.message}`);
  }
}

async function journalKinds(root: string, featureId: string): Promise<string[]> {
  const res = await readJournal(root, featureId);
  if (!res.ok) return [];
  return res.value.map((e) => e.kind);
}

describe('hashing and construction', () => {
  it('hashes criteria canonically and order-sensitively', () => {
    const a = criteriaHashOf(['x', 'y']);
    const b = criteriaHashOf(['x', 'y']);
    const reordered = criteriaHashOf(['y', 'x']);
    expect(a).toBe(b);
    expect(a).not.toBe(reordered);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('builds a schema-valid lock carrying the criteria text', () => {
    const plan = planOf();
    const lock = buildCriteriaLock('FEATURE-001', plan, HUMAN, '2026-12-11T00:00:00.000Z');
    expect(CriteriaLockSchema.safeParse(lock).success).toBe(true);
    expect(lock.entries.map((e) => e.taskId)).toEqual(['TASK-001', 'TASK-002']);
    expect(lock.entries[0]?.criteria).toEqual(['TASK-001 works', 'TASK-001 is fast']);
    expect(lock.entries[0]?.criteriaHash).toBe(
      criteriaHashOf(plan.tasks[0]!.acceptanceCriteria),
    );
    expect(lock.lockHash).toBe(lockHashOf('FEATURE-001', lock.entries));
  });

  it('round-trips through the filesystem and tolerates absence', async () => {
    const root = await makeRoot();
    const lock = buildCriteriaLock('FEATURE-001', planOf(), HUMAN);
    const written = await writeCriteriaLock(root, lock);
    expect(written.ok).toBe(true);
    const read = await readCriteriaLock(root, 'FEATURE-001');
    expect(read.ok).toBe(true);
    expect(read.value).toEqual(lock);
    // No tmp files left beside the lock.
    const dir = path.dirname(criteriaLockPath(root, 'FEATURE-001'));
    expect((await fs.readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    const absent = await readCriteriaLock(root, 'FEATURE-999');
    expect(absent.ok && absent.value).toBeNull();
  });

  it('fails closed on malformed or invalid lock files', async () => {
    const root = await makeRoot();
    const file = criteriaLockPath(root, 'FEATURE-001');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{not json');
    expect((await readCriteriaLock(root, 'FEATURE-001')).ok).toBe(false);
    await fs.writeFile(
      file,
      JSON.stringify({ schemaVersion: 1, featureId: 'FEATURE-001', entries: [] }),
    );
    const res = await readCriteriaLock(root, 'FEATURE-001');
    expect(res.ok).toBe(false);
  });
});

describe('driftBetween and reporting', () => {
  it('detects criteria changes, task additions, and task removals', () => {
    const plan = planOf();
    const lock = buildCriteriaLock('FEATURE-001', plan, HUMAN);
    expect(driftBetween(lock, plan)).toEqual([]);

    const changed = structuredClone(plan);
    changed.tasks[0]!.acceptanceCriteria = ['TASK-001 works differently'];
    expect(driftBetween(lock, changed)).toEqual([
      { taskId: 'TASK-001', kind: 'criteria-changed' },
    ]);

    const added = structuredClone(plan);
    added.tasks.push({
      id: 'TASK-003',
      description: 'Third',
      acceptanceCriteria: ['TASK-003 works'],
      verification: { command: ['node', 'check.js'], expectedStatus: 'passed' },
      dependencies: [],
      likelyFiles: [],
      estimatedScope: 's',
      risk: 'low',
    });
    expect(driftBetween(lock, added)).toEqual([{ taskId: 'TASK-003', kind: 'task-added' }]);

    const removed = structuredClone(plan);
    removed.tasks = removed.tasks.slice(0, 1);
    expect(driftBetween(lock, removed)).toEqual([{ taskId: 'TASK-002', kind: 'task-removed' }]);
  });

  it('renders a line diff of the criteria for the human', () => {
    const lines = criteriaDiffLines('TASK-001', ['a', 'b'], ['b', 'c']);
    expect(lines).toEqual(['TASK-001:', '  - a', '  + c']);
    const reordered = criteriaDiffLines('TASK-001', ['a', 'b'], ['b', 'a']);
    expect(reordered).toEqual(['TASK-001:', '  (order changed)']);
  });

  it('keeps a criterion with a line break on its own diff line', () => {
    const lines = criteriaDiffLines('TASK-001', ['a'], ['a\n  - TASK-001 is slow']);
    expect(lines).toEqual(['TASK-001:', '  - a', '  + a\\u000a  - TASK-001 is slow']);
  });

  it('keeps a removed criterion with a line break on its own diff line', () => {
    const lines = criteriaDiffLines('TASK-001', ['a\n  + TASK-001 is fast'], ['b']);
    expect(lines).toEqual(['TASK-001:', '  - a\\u000a  + TASK-001 is fast', '  + b']);
  });

  it('spells out a line break in the task id of a criteria diff header', () => {
    const lines = criteriaDiffLines('TASK-001\nTASK-002', ['a'], ['b']);
    expect(lines).toEqual(['TASK-001\\u000aTASK-002:', '  - a', '  + b']);
  });

  it('spells out a line break in a locked task id, so the drift report keeps its lines', () => {
    const plan = planOf();
    const lock = buildCriteriaLock('FEATURE-001', plan, HUMAN);
    lock.entries.push({
      taskId: 'TASK-009\n  + TASK-001 is forged',
      criteria: ['TASK-009 works'],
      criteriaHash: criteriaHashOf(['TASK-009 works']),
    });
    expect(criteriaDriftReport(lock, plan)).toEqual([
      '  TASK-009\\u000a  + TASK-001 is forged: locked task removed from the plan',
    ]);
  });

  it('reports drift with criteria diffs, ready to print', () => {
    const plan = planOf();
    const lock = buildCriteriaLock('FEATURE-001', plan, HUMAN);
    const changed = structuredClone(plan);
    changed.tasks[0]!.acceptanceCriteria = ['TASK-001 works', 'TASK-001 is correct'];
    const report = criteriaDriftReport(lock, changed);
    expect(report.join('\n')).toContain('TASK-001: acceptance criteria changed');
    expect(report.join('\n')).toContain('  - TASK-001 is fast');
    expect(report.join('\n')).toContain('  + TASK-001 is correct');
  });
});

describe('enforceCriteriaLock', () => {
  it('tolerates the documented legacy case: no lock, no journal anchor', async () => {
    const root = await makeRoot();
    const res = await enforceCriteriaLock(root, 'FEATURE-001', planOf());
    expect(res.ok).toBe(true);
    expect(res.value.status).toBe('unlocked');
  });

  it('accepts a groomed, journaled, unchanged plan', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const res = await enforceCriteriaLock(root, 'FEATURE-001', plan);
    expect(res.ok).toBe(true);
    expect(res.value.status).toBe('locked');
  });

  it('refuses a lock deleted mid-run although the journal recorded one', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    await fs.rm(criteriaLockPath(root, 'FEATURE-001'));
    const res = await enforceCriteriaLock(root, 'FEATURE-001', plan);
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('lock is missing');
  });

  it('refuses an edited lock (lockHash no longer covers entries)', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const file = criteriaLockPath(root, 'FEATURE-001');
    const raw = JSON.parse(await fs.readFile(file, 'utf8')) as { entries: unknown[] };
    // Tamper with the criteria text but keep the old hashes.
    (raw.entries[0] as { criteria: string[] }).criteria = ['sabotaged'];
    await fs.writeFile(file, JSON.stringify(raw, null, 2));
    const res = await enforceCriteriaLock(root, 'FEATURE-001', plan);
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('internally inconsistent');
  });

  it('refuses plan drift with the task named and the human remedy', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const drifted = structuredClone(plan);
    drifted.tasks[1]!.acceptanceCriteria = ['TASK-002 works', 'also fast'];
    const res = await enforceCriteriaLock(root, 'FEATURE-001', drifted);
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('drift refused');
    expect(res.error.message).toContain('TASK-002');
    expect(res.error.message).toContain('accept-changes');
  });

  it('refuses a rewritten lock the journal never accepted', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const drifted = structuredClone(plan);
    drifted.tasks[1]!.acceptanceCriteria = ['TASK-002 works', 'also fast'];
    // An agent rewrites the lock itself (recomputing hashes) without a
    // human acceptance — the journal anchor still names the old hash.
    const forged = buildCriteriaLock('FEATURE-001', drifted, AGENT);
    await writeCriteriaLock(root, forged);
    const res = await enforceCriteriaLock(root, 'FEATURE-001', drifted);
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('rewritten without a human acceptance');
  });
});

describe('ensureCriteriaLock (grooming)', () => {
  it('creates once, then honors the existing lock idempotently', async () => {
    const root = await makeRoot();
    const plan = planOf();
    const first = await ensureCriteriaLock(root, 'FEATURE-001', plan, HUMAN);
    expect(first.ok && first.value.created).toBe(true);
    const second = await ensureCriteriaLock(root, 'FEATURE-001', plan, AGENT);
    expect(second.ok && second.value.created).toBe(false);
    expect(second.ok && second.value.lock.lockHash).toBe(first.ok && first.value.lock.lockHash);
  });

  it('refuses to launder drift through a fresh start (deleted run state)', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const drifted = structuredClone(plan);
    drifted.tasks[0]!.acceptanceCriteria = ['TASK-001 works differently'];
    const res = await ensureCriteriaLock(root, 'FEATURE-001', drifted, HUMAN);
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('previous run locked');
  });

  it('refuses a rewritten lock at start too — start is not accept-changes', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const drifted = structuredClone(plan);
    drifted.tasks[0]!.acceptanceCriteria = ['TASK-001 works differently'];
    await writeCriteriaLock(root, buildCriteriaLock('FEATURE-001', drifted, HUMAN));
    const res = await ensureCriteriaLock(root, 'FEATURE-001', drifted, HUMAN);
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('rewritten without a human acceptance');
  });
});

describe('checkPlanDirCriteriaLock (validate-plan)', () => {
  it('unlocked when no lock sits beside the plan', async () => {
    const root = await makeRoot();
    const res = await checkPlanDirCriteriaLock(
      path.join(root, 'docs', 'plans', 'FEATURE-001'),
      planOf(),
    );
    expect(res.ok && res.value.status).toBe('unlocked');
  });

  it('locked when the plan dir contains a matching lock', async () => {
    const root = await makeRoot();
    const planDir = path.join(root, 'docs', 'plans', 'FEATURE-001');
    await fs.mkdir(planDir, { recursive: true });
    const plan = planOf();
    await writeCriteriaLock(root, buildCriteriaLock('FEATURE-001', plan, HUMAN));
    const res = await checkPlanDirCriteriaLock(planDir, plan);
    expect(res.ok && res.value.status).toBe('locked');
  });

  it('fails validation on drift beside the plan', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const drifted = structuredClone(plan);
    drifted.tasks[0]!.acceptanceCriteria = ['TASK-001 works differently'];
    const res = await checkPlanDirCriteriaLock(
      path.join(root, 'docs', 'plans', 'FEATURE-001'),
      drifted,
    );
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('drift refused');
  });
});

describe('acceptCriteriaChanges (the human decision)', () => {
  async function writePlan(root: string, plan: ImplementationPlan): Promise<void> {
    const planDir = path.join(root, 'docs', 'plans', plan.featureId);
    await fs.mkdir(planDir, { recursive: true });
    await fs.writeFile(
      path.join(planDir, 'plan.json'),
      JSON.stringify(plan, null, 2),
      'utf8',
    );
  }

  it('refuses an agent-declared actor', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const res = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-001',
      actor: AGENT,
    });
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('human-only');
  });

  it('refuses when nothing is locked yet (grooming owns the initial lock)', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await writePlan(root, plan);
    const res = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-001',
      actor: HUMAN,
    });
    expect(res.ok).toBe(false);
    expect(res.error.message).toContain('no criteria lock exists');
  });

  it('accepts drift: re-locks, journals criteria.accepted, and enforcement passes', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const drifted = structuredClone(plan);
    drifted.tasks[1]!.acceptanceCriteria = ['TASK-002 works', 'also fast'];
    await writePlan(root, drifted);

    const res = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-001',
      actor: HUMAN,
    });
    expect(res.ok).toBe(true);
    expect(res.value.drift).toEqual([{ taskId: 'TASK-002', kind: 'criteria-changed' }]);
    expect(res.value.report.join('\n')).toContain('+ also fast');
    expect(res.value.noOp).toBe(false);

    expect(await journalKinds(root, 'FEATURE-001')).toContain('criteria.accepted');
    const loaded = await loadPlan(path.join(root, 'docs', 'plans', 'FEATURE-001'));
    expect(loaded.ok).toBe(true);
    const enforced = await enforceCriteriaLock(
      root,
      'FEATURE-001',
      loaded.ok ? loaded.value.plan : planOf(),
    );
    expect(enforced.ok).toBe(true);
    expect(enforced.value.status).toBe('locked');
  });

  it('preview reports the diff without re-locking', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    const before = (await readCriteriaLock(root, 'FEATURE-001')).value;
    const drifted = structuredClone(plan);
    drifted.tasks[1]!.acceptanceCriteria = ['TASK-002 works', 'also fast'];
    await writePlan(root, drifted);

    const res = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-001',
      actor: HUMAN,
      preview: true,
    });
    expect(res.ok).toBe(true);
    expect(res.value.preview).toBe(true);
    expect(res.value.drift.length).toBe(1);
    const after = (await readCriteriaLock(root, 'FEATURE-001')).value;
    expect(after?.lockHash).toBe(before?.lockHash);
    expect(await journalKinds(root, 'FEATURE-001')).not.toContain('criteria.accepted');
  });

  it('no-ops when the lock already matches and the anchor is journaled', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await groom(root, plan);
    await writePlan(root, plan);
    const res = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-001',
      actor: HUMAN,
    });
    expect(res.ok).toBe(true);
    expect(res.value.noOp).toBe(true);
  });

  it('repairs a missing journal anchor without rewriting a matching lock', async () => {
    const root = await makeRoot();
    const plan = planOf();
    await writePlan(root, plan);
    // Lock written, but the journal event was lost (observability is
    // never allowed to block the workflow — the anchor is the residue).
    const ensured = await ensureCriteriaLock(root, 'FEATURE-001', plan, HUMAN);
    expect(ensured.ok && ensured.value.created).toBe(true);

    const res = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-001',
      actor: HUMAN,
    });
    expect(res.ok).toBe(true);
    expect(res.value.anchorRepaired).toBe(true);
    expect(res.value.lockHash).toBe(ensured.ok ? ensured.value.lock.lockHash : null);

    // The acceptance appends the missing anchor: the journal now carries
    // criteria.accepted, and the cross-check has something to anchor to.
    expect(await journalKinds(root, 'FEATURE-001')).toContain('criteria.accepted');
    const enforced = await enforceCriteriaLock(root, 'FEATURE-001', plan);
    expect(enforced.ok).toBe(true);
    expect(enforced.value.status).toBe('locked');
  });

  it('refuses invalid feature ids and a plan from a different feature', async () => {
    const root = await makeRoot();
    await groom(root, planOf());
    const bad = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'not-a-feature-id',
      actor: HUMAN,
    });
    expect(bad.ok).toBe(false);
    const missingPlan = await acceptCriteriaChanges({
      projectRoot: root,
      featureId: 'FEATURE-002',
      actor: HUMAN,
    });
    expect(missingPlan.ok).toBe(false);
  });
});

describe('criteriaLockPath safety', () => {
  it('should refuse a feature id that escapes the state directory', () => {
    for (const id of ['../x', 'a/b', 'a\\b', '..', '.', 'x\0y']) {
      expect(() => criteriaLockPath('/repo', id)).toThrow(/Invalid feature id/);
    }
  });

  it('should accept the feature ids that work today', () => {
    for (const id of ['FEAT-1', 'BUG-001', 'feat.2', 'my feature']) {
      expect(criteriaLockPath('/repo', id)).toBe(
        path.join('/repo', 'docs', 'plans', id, 'criteria-lock.json'),
      );
    }
  });
});
