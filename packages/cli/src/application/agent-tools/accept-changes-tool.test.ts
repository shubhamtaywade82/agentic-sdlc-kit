// `kit_accept_changes` moves the same sides as `kit accept-changes`: the criteria lock and the run's
// control pins, either of which may be absent.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appendJournalEvent,
  ensureControlPins,
  ensureCriteriaLock,
  loadPlan,
  readJournal,
} from '@agentic-sdlc-kit/core';
import { makeTempDir, type TempDir } from '@agentic-sdlc-kit/testing';
import { runKitAcceptChanges } from './human-approval-tools.js';
import type { ApprovalToolResult, ToolContextLike } from './elicitation-bridge.js';

const FEATURE = 'FEATURE-001';
const HUMAN = { kind: 'human' } as const;
const APPROVE = { action: 'accept', content: { decision: 'Approve once' } };
const REJECT = { action: 'accept', content: { decision: 'Reject' } };

type Answer = { action: string; content?: Record<string, unknown> };
type AskedForm = Extract<ApprovalToolResult, { inputRequired: unknown }>['inputRequired'];

/** A host that answers each question and calls the tool again, as MCP hosts do. */
async function drive(root: string, answer: Answer) {
  const forms: AskedForm[] = [];
  const asked = new Map<string, number>();
  const call = (ctx: ToolContextLike) => runKitAcceptChanges({ featureId: FEATURE }, ctx, root);
  let result = await call({ canElicit: true, asked, clientName: 'agy' });
  while ('inputRequired' in result) {
    const form = result.inputRequired;
    forms.push(form);
    asked.set(form.key, Date.now() - 1000); // a person took a second to read it
    result = await call({ canElicit: true, asked, clientName: 'agy', inputResponses: { [form.key]: answer } });
  }
  return { result, forms };
}

async function write(root: string, rel: string, content: string): Promise<void> {
  const file = path.join(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

async function writePlan(root: string, criterion: string): Promise<void> {
  const task = {
    id: 'TASK-001',
    description: 'Implement TASK-001',
    acceptanceCriteria: [criterion],
    verification: { command: ['node', 'check.js'], expectedStatus: 'passed' },
    dependencies: [],
    likelyFiles: ['src/TASK-001.ts'],
    estimatedScope: 's',
    risk: 'low',
  };
  const plan = { featureId: FEATURE, tasks: [task], edges: [], verticalSlices: [[task.id]] };
  await write(root, `docs/plans/${FEATURE}/plan.json`, JSON.stringify(plan, null, 2));
}

async function lockCriteria(root: string): Promise<void> {
  const plan = await loadPlan(path.join(root, 'docs', 'plans', FEATURE));
  if (!plan.ok) throw new Error(plan.error.message);
  const res = await ensureCriteriaLock(root, FEATURE, plan.value.plan, HUMAN);
  if (!res.ok) throw new Error(res.error.message);
}

async function startRun(root: string): Promise<void> {
  const pinned = await ensureControlPins(root, FEATURE, HUMAN);
  if (!pinned.ok) throw new Error(pinned.error.message);
  const started = await appendJournalEvent(root, {
    featureId: FEATURE,
    kind: 'workflow.started',
    actor: HUMAN,
    payload: { taskCount: 1, executionOrder: ['TASK-001'] },
  });
  if (!started.ok) throw new Error(started.error.message);
}

async function accepted(root: string) {
  const journal = await readJournal(root, FEATURE);
  // Nothing was ever written for a feature with no lock and no run.
  if (!journal.ok && journal.error.message.startsWith('No journal found')) return [];
  if (!journal.ok) throw new Error(journal.error.message);
  return journal.value.filter((e) => e.kind === 'criteria.accepted' || e.kind === 'control.accepted');
}

const lockFile = (root: string) =>
  path.join(root, 'docs', 'plans', FEATURE, 'criteria-lock.json');

describe('kit_accept_changes with one side, both sides and neither', () => {
  let dir: TempDir;

  beforeEach(async () => {
    dir = await makeTempDir('kit-accept-tool-');
    await writePlan(dir.path, 'TASK-001 works');
    await write(dir.path, `docs/specifications/features/${FEATURE}/SPEC.md`, '# Spec\n\nShips the thing.\n');
    await write(dir.path, '.ai-kit/project.yml', 'schemaVersion: 1\nstack: [node]\n');
  });
  afterEach(async () => dir.cleanup());

  it('accepts a criteria lock with no run, and reports success', async () => {
    await lockCriteria(dir.path);
    await writePlan(dir.path, 'TASK-001 still works');

    const { result, forms } = await drive(dir.path, APPROVE);

    expect(result).toMatchObject({ ok: true, value: { noOp: false, controlPlane: null } });
    expect(forms).toHaveLength(1);
    expect((await accepted(dir.path)).map((e) => e.kind)).toEqual(['criteria.accepted']);
  });

  it('accepts run pins with no criteria lock, and reports success', async () => {
    await startRun(dir.path);
    await writePlan(dir.path, 'TASK-001 still works');

    const { result, forms } = await drive(dir.path, APPROVE);

    expect(result).toMatchObject({ ok: true, value: { controlPlane: { changed: ['plan'], noOp: false } } });
    expect(forms).toHaveLength(1);
    expect((await accepted(dir.path)).map((e) => e.kind)).toEqual(['control.accepted']);
  });

  it('accepts both sides and records the authorization on the criteria acceptance', async () => {
    await lockCriteria(dir.path);
    await startRun(dir.path);
    await writePlan(dir.path, 'TASK-001 still works');

    const { result } = await drive(dir.path, APPROVE);

    expect(result).toMatchObject({ ok: true, value: { noOp: false, controlPlane: { noOp: false } } });
    const events = await accepted(dir.path);
    expect(events.map((e) => e.kind)).toEqual(['criteria.accepted', 'control.accepted']);
    expect(events[0]!.payload).toMatchObject({ authorization: { mechanism: 'mcp-elicitation', outcome: 'accept' } });
  });

  it('refuses a feature with neither, without asking', async () => {
    const { result, forms } = await drive(dir.path, APPROVE);

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Nothing to accept') });
    expect(forms).toHaveLength(0);
    expect(await accepted(dir.path)).toEqual([]);
  });

  it.each([
    ['a criteria lock only', lockCriteria],
    ['run pins only', startRun],
  ])('writes nothing for %s when the user rejects', async (_name, arrange) => {
    await arrange(dir.path);
    await writePlan(dir.path, 'TASK-001 still works');
    const before = await fs.readFile(lockFile(dir.path), 'utf8').catch(() => null);

    const { result } = await drive(dir.path, REJECT);

    expect(result).toMatchObject({ needsHuman: true });
    expect(await accepted(dir.path)).toEqual([]);
    expect(await fs.readFile(lockFile(dir.path), 'utf8').catch(() => null)).toBe(before);
  });
});
