// packages/core/src/planning/control-pins.test.ts
//
// Control-artifact pins (B-01): the plan directory, the spec directory and the project profile are
// digested when a run starts and re-checked at every phase. The baseline is the journal, so the
// pins are refused whenever they cannot be read, and only a human can move them.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { JournalActor } from '@agentic-sdlc-kit/contracts';
import {
  acceptControlPins,
  enforceControlPins,
  ensureControlPins,
} from './control-pins.js';
import {
  currentControlDigests,
  driftedArtifacts,
  type ControlDigests,
} from './control-digests.js';
import { appendJournalEvent, journalPath, readJournal } from '../workflows/journal.js';

const HUMAN: JournalActor = { kind: 'human' };
const AGENT: JournalActor = { kind: 'agent', host: 'claude-code' };
const FEATURE = 'FEATURE-001';
const ROOTS: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-control-pins-'));
  ROOTS.push(root);
  await write(root, `docs/plans/${FEATURE}/plan.json`, '{"featureId":"FEATURE-001","verify":"node check.js"}\n');
  await write(root, `docs/specifications/features/${FEATURE}/SPEC.md`, '# Spec\n\nShips the thing.\n');
  await write(root, '.ai-kit/project.yml', 'schemaVersion: 1\nstack: [node]\n');
  return root;
}

async function write(root: string, rel: string, content: string): Promise<void> {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => fs.rm(r, { recursive: true, force: true })));
});

async function started(root: string): Promise<void> {
  await appendJournalEvent(root, {
    featureId: FEATURE,
    kind: 'workflow.started',
    actor: HUMAN,
    payload: { taskCount: 1, executionOrder: ['TASK-001'] },
  });
}

async function pinned(root: string): Promise<void> {
  const res = await ensureControlPins(root, FEATURE, HUMAN);
  expect(res.ok).toBe(true);
}

function digestsOf(res: Awaited<ReturnType<typeof currentControlDigests>>): ControlDigests {
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
}

describe('driftedArtifacts (pure)', () => {
  it('names only the artifacts whose digest moved', () => {
    const before: ControlDigests = { plan: 'a', spec: 'b', profile: 'c' };
    expect(driftedArtifacts(before, { plan: 'a', spec: 'X', profile: 'c' })).toEqual(['spec']);
    expect(driftedArtifacts(before, before)).toEqual([]);
  });
});

describe('ensureControlPins', () => {
  it('pins the plan, spec and profile on the first start and journals the digests', async () => {
    const root = await makeRoot();
    const res = await ensureControlPins(root, FEATURE, HUMAN);
    expect(res.ok && res.value.created).toBe(true);
    const journal = await readJournal(root, FEATURE);
    if (!journal.ok) throw new Error(journal.error.message);
    const pin = journal.value.find((e) => e.kind === 'control.pinned');
    expect(pin?.payload['digests']).toEqual(digestsOf(await currentControlDigests(root, FEATURE)));
  });

  it('is idempotent when nothing changed', async () => {
    const root = await makeRoot();
    await pinned(root);
    const again = await ensureControlPins(root, FEATURE, HUMAN);
    expect(again.ok && again.value.created).toBe(false);
  });

  it('refuses to re-pin a plan that drifted since its pin (no silent re-baseline)', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, `docs/plans/${FEATURE}/plan.json`, '{"verify":"true"}\n');
    const res = await ensureControlPins(root, FEATURE, HUMAN);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/plan/);
  });

  it('refuses to pin a run that started before pinning existed (legacy run)', async () => {
    const root = await makeRoot();
    await started(root);
    const res = await ensureControlPins(root, FEATURE, HUMAN);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/kit accept-changes/);
  });
});

describe('enforceControlPins', () => {
  it('passes when no control artifact changed', async () => {
    const root = await makeRoot();
    await pinned(root);
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(true);
  });

  it('refuses when the plan changes even if no acceptance criterion did (a swapped verification command)', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, `docs/plans/${FEATURE}/plan.json`, '{"featureId":"FEATURE-001","verify":"true"}\n');
    const res = await enforceControlPins(root, FEATURE);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/plan/);
  });

  it('refuses when the spec changes', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, `docs/specifications/features/${FEATURE}/SPEC.md`, '# Spec\n\nShips nothing.\n');
    const res = await enforceControlPins(root, FEATURE);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/spec/);
  });

  it('refuses when the project profile changes', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, '.ai-kit/project.yml', 'schemaVersion: 1\nstack: [node]\nreview:\n  required: false\n');
    const res = await enforceControlPins(root, FEATURE);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/profile/);
  });

  it('refuses when a second plan file appears beside plan.json (the loader prefers plan.json, a shadow must not pass)', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, `docs/plans/${FEATURE}/PLAN.md`, '# shadow\n');
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(false);
  });

  it('does not count the criteria lock itself: rewriting it is the criteria gate’s business', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, `docs/plans/${FEATURE}/criteria-lock.json`, '{"schemaVersion":1}\n');
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(true);
  });

  it('refuses a spec directory that holds a symbolic link (never followed, fail closed)', async () => {
    const root = await makeRoot();
    await pinned(root);
    const outside = path.join(root, 'outside.md');
    await write(root, 'outside.md', 'elsewhere\n');
    await fs.symlink(outside, path.join(root, `docs/specifications/features/${FEATURE}/LINK.md`));
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(false);
  });

  it('passes when no run has started and nothing is pinned', async () => {
    const root = await makeRoot();
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(true);
  });

  it('refuses a started run with no pin: a legacy run is never silently tolerated', async () => {
    const root = await makeRoot();
    await started(root);
    const res = await enforceControlPins(root, FEATURE);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/kit accept-changes/);
  });

  it('refuses when the journal is corrupt: an unreadable baseline is not "never started"', async () => {
    const root = await makeRoot();
    await pinned(root);
    await fs.writeFile(journalPath(root, FEATURE), 'not json\n', 'utf8');
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(false);
  });
});

describe('acceptControlPins (human-only)', () => {
  it('refuses an agent-declared actor', async () => {
    const root = await makeRoot();
    await pinned(root);
    const res = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: AGENT });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/human/);
  });

  it('re-pins after a deliberate change, journals it, and lets the phases pass again', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, `docs/plans/${FEATURE}/plan.json`, '{"verify":"node check.js --strict"}\n');
    const res = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok && res.value.changed).toEqual(['plan']);
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(true);
    const journal = await readJournal(root, FEATURE);
    if (!journal.ok) throw new Error(journal.error.message);
    expect(journal.value.some((e) => e.kind === 'control.accepted')).toBe(true);
  });

  it('is a no-op when nothing drifted, and writes nothing', async () => {
    const root = await makeRoot();
    await pinned(root);
    const before = await readJournal(root, FEATURE);
    const res = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok && res.value.noOp).toBe(true);
    const after = await readJournal(root, FEATURE);
    if (!before.ok || !after.ok) throw new Error('journal unreadable');
    expect(after.value.length).toBe(before.value.length);
  });

  it('previews the drift without re-pinning', async () => {
    const root = await makeRoot();
    await pinned(root);
    await write(root, '.ai-kit/project.yml', 'changed\n');
    const res = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN, preview: true });
    expect(res.ok && res.value.changed).toEqual(['profile']);
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(false);
  });

  it('establishes the first pin for a legacy run, as a recorded human decision', async () => {
    const root = await makeRoot();
    await started(root);
    const res = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok && res.value.changed).toEqual(['plan', 'spec', 'profile']);
    expect((await enforceControlPins(root, FEATURE)).ok).toBe(true);
  });

  it('refuses when there is no run and nothing to accept', async () => {
    const root = await makeRoot();
    const res = await acceptControlPins({ projectRoot: root, featureId: FEATURE, actor: HUMAN });
    expect(res.ok).toBe(false);
  });
});
