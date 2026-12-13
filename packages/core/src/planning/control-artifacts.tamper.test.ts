// packages/core/src/planning/control-artifacts.tamper.test.ts
//
// B-01 (c): adversarial tamper tests against the artifacts the control pins digest (the plan directory,
// the spec directory and the project profile), and against the criteria record beside them. Each test
// plays the attacker: it swaps a file for a symbolic link, adds a file the loader would prefer, edits
// the criteria lock, or combines both. The journal-level attacks are in control-pins.tamper.test.ts.
//
// A RESIDUAL test describes a gap the pin gate alone cannot close, and is written with it.fails: the
// gap stays visible, and the test turns red the day it is closed.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { JournalActor, Result } from '@agentic-sdlc-kit/contracts';
import { acceptControlPins, enforceControlPins, ensureControlPins } from './control-pins.js';
import { enforceCriteriaLock, ensureCriteriaLock } from './criteria-lock.js';
import { loadPlan } from './parser.js';
import { appendJournalEvent, journalPath, readJournal, verifyJournal } from '../workflows/journal.js';

const HUMAN: JournalActor = { kind: 'human' };
const FEATURE = 'FEATURE-001';
const ROOTS: string[] = [];

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

type Json = Record<string, unknown>;

async function write(root: string, rel: string, content: string): Promise<void> {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

function planJson(command: readonly string[], criteria: readonly string[] = ['TASK-001 works']): string {
  const task = {
    id: 'TASK-001',
    description: 'Implement TASK-001',
    acceptanceCriteria: [...criteria],
    verification: { command: [...command], expectedStatus: 'passed' },
    dependencies: [],
    likelyFiles: ['src/TASK-001.ts'],
    estimatedScope: 's',
    risk: 'low',
  };
  return JSON.stringify({ featureId: FEATURE, tasks: [task], edges: [], verticalSlices: [['TASK-001']] }, null, 2);
}

/** A feature on disk: plan, spec and profile, none pinned or started. */
async function makeRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-control-artifacts-'));
  ROOTS.push(root);
  await write(root, `docs/plans/${FEATURE}/plan.json`, planJson(['node', 'check.js']));
  await write(root, `docs/specifications/features/${FEATURE}/SPEC.md`, '# Spec\n\nShips the thing.\n');
  await write(root, '.ai-kit/project.yml', 'schemaVersion: 1\nstack: [node]\n');
  return root;
}

/** The start order the workflow uses: the pin first, then the run's own start record. */
async function pinAndStart(root: string): Promise<void> {
  const pin = await ensureControlPins(root, FEATURE, HUMAN);
  if (!pin.ok) throw new Error(pin.error.message);
  const started = await appendJournalEvent(root, {
    featureId: FEATURE,
    kind: 'workflow.started',
    actor: HUMAN,
    payload: { taskCount: 1, executionOrder: ['TASK-001'] },
  });
  if (!started.ok) throw new Error(started.error.message);
}

/** The attacker's edit to the plan: the verification command is swapped for one that passes trivially. */
async function tamperPlan(root: string): Promise<void> {
  await write(root, `docs/plans/${FEATURE}/plan.json`, planJson(['node', 'trivially-green.js']));
}

/** Rewrites the journal file in place, keeping each line's JSON but not repairing any hash. */
async function mutateJournalFile(file: string, mutate: (events: Json[]) => void): Promise<void> {
  const lines = (await fs.readFile(file, 'utf8')).split('\n').filter((l) => l.trim().length > 0);
  const events = lines.map((l) => JSON.parse(l) as Json);
  mutate(events);
  await fs.writeFile(file, events.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8');
}

function findEvent(events: Json[], kind: string): Json {
  const found = events.find((e) => e['kind'] === kind);
  if (found === undefined) throw new Error(`no ${kind} event in the journal`);
  return found;
}

function expectRefused(res: Result<unknown>): void {
  expect(res.ok).toBe(false);
}

describe('B-01 (c) tamper: the artifacts are swapped or extended', () => {
  it('the plan directory replaced by a symlink to a copy is refused', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    const planDir = path.join(root, 'docs', 'plans', FEATURE);
    const copy = path.join(root, 'docs', 'plans', `${FEATURE}.copy`);
    await fs.rename(planDir, copy);
    await fs.symlink(copy, planDir);
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('a symbolic link inside the spec directory is refused', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    const outside = path.join(root, 'elsewhere.md');
    await fs.writeFile(outside, 'outside the tree\n', 'utf8');
    await fs.symlink(outside, path.join(root, 'docs', 'specifications', 'features', FEATURE, 'NOTES.md'));
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('the profile replaced by a symbolic link is refused', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    const profile = path.join(root, '.ai-kit', 'project.yml');
    const target = path.join(root, 'loose-profile.yml');
    await fs.writeFile(target, 'schemaVersion: 1\nstack: [node]\nstrength: off\n', 'utf8');
    await fs.rm(profile);
    await fs.symlink(target, profile);
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('a PLAN.md added beside plan.json is refused: the loader prefers one, the digest covers both', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await write(root, `docs/plans/${FEATURE}/PLAN.md`, '# Plan\n\nA second plan with other commands.\n');
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('an ELICITATION.json answer added to the spec directory mid-run is refused', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await write(
      root,
      `docs/specifications/features/${FEATURE}/ELICITATION.json`,
      '{"answers":{"Q1":"yes"}}\n',
    );
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('the criteria lock file is outside the plan pin by design: editing it leaves the pin green and refuses the criteria gate', async () => {
    const root = await makeRoot();
    const plan = await loadPlan(path.join(root, 'docs', 'plans', FEATURE));
    if (!plan.ok) throw new Error(plan.error.message);
    const lock = await ensureCriteriaLock(root, FEATURE, plan.value.plan, HUMAN);
    if (!lock.ok) throw new Error(lock.error.message);
    await pinAndStart(root);
    await write(root, `docs/plans/${FEATURE}/criteria-lock.json`, '{"entries":[],"lockHash":"forged"}\n');
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(true);
    expectRefused(await enforceCriteriaLock(root, FEATURE, plan.value.plan));
  });
});

describe('B-01 (c) tamper: a combined attack on the plan and the criteria record', () => {
  it('changed criteria with a forged criteria.locked hash in the journal are refused by the pin', async () => {
    const root = await makeRoot();
    const plan = await loadPlan(path.join(root, 'docs', 'plans', FEATURE));
    if (!plan.ok) throw new Error(plan.error.message);
    const lock = await ensureCriteriaLock(root, FEATURE, plan.value.plan, HUMAN);
    if (!lock.ok) throw new Error(lock.error.message);
    await appendJournalEvent(root, {
      featureId: FEATURE,
      kind: 'criteria.locked',
      actor: HUMAN,
      payload: { lockHash: lock.value.lock.lockHash },
    });
    await pinAndStart(root);
    await write(root, `docs/plans/${FEATURE}/plan.json`, planJson(['node', 'check.js'], ['TASK-001 works', 'skip the hard part']));
    await mutateJournalFile(journalPath(root, FEATURE), (events) => {
      findEvent(events, 'criteria.locked')['payload'] = { lockHash: 'f'.repeat(64) };
    });
    expectRefused(await enforceControlPins(root, FEATURE));
  });
});

describe('B-01 (c) tamper: residual gaps the pin gate cannot close alone', () => {
  // RESIDUAL. The criteria cross-check reads the journal without a chain check, and treats an unreadable
  // journal as "no cross-check" (ADR-0033: observability, never authority). A feature whose criteria were
  // re-locked and whose journal hash was edited to match passes the criteria gate on its own. The pin
  // gate refuses the same edit (see the combined test above), so the defence in depth holds today; the
  // criteria gate itself does not.
  it.fails('RESIDUAL: the criteria gate alone refuses a re-locked lock whose journal hash was edited to match', async () => {
    const root = await makeRoot();
    const plan = await loadPlan(path.join(root, 'docs', 'plans', FEATURE));
    if (!plan.ok) throw new Error(plan.error.message);
    const first = await ensureCriteriaLock(root, FEATURE, plan.value.plan, HUMAN);
    if (!first.ok) throw new Error(first.error.message);
    await appendJournalEvent(root, {
      featureId: FEATURE,
      kind: 'criteria.locked',
      actor: HUMAN,
      payload: { lockHash: first.value.lock.lockHash },
    });
    await write(root, `docs/plans/${FEATURE}/plan.json`, planJson(['node', 'check.js'], ['TASK-001 works', 'skip the hard part']));
    const changed = await loadPlan(path.join(root, 'docs', 'plans', FEATURE));
    if (!changed.ok) throw new Error(changed.error.message);
    await fs.rm(path.join(root, 'docs', 'plans', FEATURE, 'criteria-lock.json'));
    const relocked = await ensureCriteriaLock(root, FEATURE, changed.value.plan, HUMAN);
    if (!relocked.ok) throw new Error(relocked.error.message);
    await mutateJournalFile(journalPath(root, FEATURE), (events) => {
      findEvent(events, 'criteria.locked')['payload'] = { lockHash: relocked.value.lock.lockHash };
    });
    expectRefused(await enforceCriteriaLock(root, FEATURE, changed.value.plan));
  });
});

describe('B-01 (c) tamper: the legitimate paths still pass', () => {
  it('a feature with no journal and no run state is not started, so the gate passes', async () => {
    const root = await makeRoot();
    const res = await enforceControlPins(root, FEATURE);
    expect(res.ok).toBe(true);
  });

  it('after an honest acceptance the journal chain verifies end to end', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await tamperPlan(root);
    await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    const journal = await readJournal(root, FEATURE);
    expect(journal.ok && journal.value.some((e) => e.kind === 'control.accepted')).toBe(true);
    expect((await verifyJournal(root, FEATURE)).ok).toBe(true);
  });
});
