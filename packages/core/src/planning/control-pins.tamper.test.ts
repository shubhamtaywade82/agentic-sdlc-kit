// packages/core/src/planning/control-pins.tamper.test.ts
//
// B-01 (c): adversarial tamper tests against the journal the control pins are read from, and the pin
// records written into it. Each test plays the attacker: it edits, truncates, reorders, forges, relocates
// or deletes state the gates read, then asserts the gate refuses. The artifact-level attacks (symbolic
// links, added files, criteria, residuals, legitimate paths) are in control-artifacts.tamper.test.ts.
//
// Out of reach of any test here, and documented as a design limit (ADR-0033, ECOSYSTEM-BACKLOG B-01):
// an attacker who can run arbitrary code can re-chain the journal and rewrite its anchor together, and
// the digests are unkeyed. A test cannot pin that down without a key the agent does not hold.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { JournalActor, Result } from '@agentic-sdlc-kit/contracts';
import { acceptControlPins, enforceControlPins, ensureControlPins } from './control-pins.js';
import { currentControlDigests, type ControlDigests } from './control-digests.js';
import { appendJournalEvent, journalPath, verifyJournal } from '../workflows/journal.js';
import { featureRunPath } from '../workflows/tdd-run-store.js';
import { projectKey } from '../workflows/state-root.js';

const HUMAN: JournalActor = { kind: 'human' };
const AGENT: JournalActor = { kind: 'agent', host: 'claude-code' };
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
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-control-tamper-'));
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

async function digestsNow(root: string): Promise<ControlDigests> {
  const res = await currentControlDigests(root, FEATURE);
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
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

function setPinDigests(event: Json, digests: ControlDigests): void {
  event['payload'] = { digests: { ...digests } };
}

async function appendPin(
  root: string,
  kind: 'control.pinned' | 'control.accepted',
  actor: JournalActor,
  digests: ControlDigests,
): Promise<void> {
  const res = await appendJournalEvent(root, {
    featureId: FEATURE,
    kind,
    actor,
    payload: { digests: { ...digests } },
  });
  if (!res.ok) throw new Error(res.error.message);
}

function expectRefused(res: Result<unknown>): void {
  expect(res.ok).toBe(false);
}

describe('B-01 (c) tamper: the journal is edited in place', () => {
  it('a pin rewritten to match a tampered plan is refused: the chain no longer verifies', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await tamperPlan(root);
    const forged = await digestsNow(root);
    await mutateJournalFile(journalPath(root, FEATURE), (events) =>
      setPinDigests(findEvent(events, 'control.pinned'), forged),
    );
    expect((await verifyJournal(root, FEATURE)).ok).toBe(false);
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('a trailing event cut from the journal is refused: the tail anchor is ahead of the file', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await mutateJournalFile(journalPath(root, FEATURE), (events) => events.pop());
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('two events swapped in the journal are refused', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await mutateJournalFile(journalPath(root, FEATURE), (events) => {
      const [first, second] = [events[0], events[1]];
      if (first === undefined || second === undefined) throw new Error('need two events');
      events[0] = second;
      events[1] = first;
    });
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('an emptied journal is refused while its anchor still records a tail', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await fs.writeFile(journalPath(root, FEATURE), '', 'utf8');
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('a journal deleted while the run state remains is refused, not read as "never started"', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    const runState = featureRunPath(root, FEATURE);
    await fs.mkdir(path.dirname(runState), { recursive: true });
    await fs.writeFile(runState, '{"schemaVersion":2}\n', 'utf8');
    await fs.rm(journalPath(root, FEATURE));
    expectRefused(await enforceControlPins(root, FEATURE));
  });
});

describe('B-01 (c) tamper: forged pin records are appended through the journal API', () => {
  it('a second control.pinned appended after the start pin is refused, even as a valid append', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await tamperPlan(root);
    await appendPin(root, 'control.pinned', HUMAN, await digestsNow(root));
    expect((await verifyJournal(root, FEATURE)).ok).toBe(true);
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('a control.accepted written by an agent actor is refused', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await tamperPlan(root);
    await appendPin(root, 'control.accepted', AGENT, await digestsNow(root));
    expectRefused(await enforceControlPins(root, FEATURE));
  });

  it('a human acceptance of the same tampered plan is the one move that re-pins it', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await tamperPlan(root);
    const accepted = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(accepted.ok).toBe(true);
    expect((await verifyJournal(root, FEATURE)).ok).toBe(true);
    const enforced = await enforceControlPins(root, FEATURE);
    expect(enforced.ok).toBe(true);
  });
});

describe('B-01 (c) tamper: the state root is relocated', () => {
  it('a copy of the state moved under KIT_STATE_DIR and forged there is refused by the same chain check', async () => {
    const root = await makeRoot();
    await pinAndStart(root);
    await tamperPlan(root);
    const forge = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-control-forge-'));
    ROOTS.push(forge);
    const relocated = path.join(forge, projectKey(root));
    await fs.cp(path.join(root, '.ai-kit'), relocated, { recursive: true });
    const forged = await digestsNow(root);
    const relocatedJournal = path.join(relocated, 'journal', 'feature-runs', `${FEATURE}.jsonl`);
    await mutateJournalFile(relocatedJournal, (events) =>
      setPinDigests(findEvent(events, 'control.pinned'), forged),
    );
    const previous = process.env['KIT_STATE_DIR'];
    process.env['KIT_STATE_DIR'] = forge;
    try {
      expectRefused(await enforceControlPins(root, FEATURE));
    } finally {
      if (previous === undefined) delete process.env['KIT_STATE_DIR'];
      else process.env['KIT_STATE_DIR'] = previous;
    }
  });
});
