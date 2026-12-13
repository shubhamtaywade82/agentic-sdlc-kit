// packages/core/src/dashboard/run-snapshot.integration.test.ts
//
// End-to-end over REAL kit records: a plan on disk, a run started and driven
// through its TDD phases by the kit's own engine. The snapshot must report
// what the gates recorded: the required action, the plan's total, and the
// journal chain — and nothing else.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { runTddPhase, startFeatureRun } from '../workflows/feature-workflow.js';
import {
  applicableQuestions, elicitationRecordPath, emptyRecord, QUESTION_BANK, recordAnswer,
  type ElicitationRecord, type QuestionStack,
} from '../elicitation/index.js';
import { readJournal } from '../workflows/journal.js';
import {
  FEATURE_RUN_SCHEMA_VERSION,
  featureRunPath,
  saveFeatureRunState,
  type FeatureRunState,
} from '../workflows/tdd-run-store.js';
import { computeNextAction } from '../workflows/next-action.js';
import type * as NextActionModule from '../workflows/next-action.js';
import { collectRunSnapshots } from './run-snapshot.js';
import { GOVERNANCE_KINDS } from './journal-snapshot.js';

// Pass-through by default: only the isolation case below makes computeNextAction throw for one run.
vi.mock('../workflows/next-action.js', async (importOriginal) => {
  const actual = await importOriginal<typeof NextActionModule>();
  return { ...actual, computeNextAction: vi.fn(actual.computeNextAction) };
});

// The clarification gate refuses a feature whose blocking questions have no user
// answer, and a scaffolded feature has none. The fixture answers them through the
// engine's own recordAnswer, as a person's `kit elicit` would, so the run starts
// through the gate rather than around it.
async function answerBlockingQuestions(root: string): Promise<void> {
  const stacks: readonly QuestionStack[] = ['node-typescript'];
  const blocking = applicableQuestions(QUESTION_BANK, stacks).filter((q) => q.blocking);
  const now = new Date('2026-12-12T09:00:00.000Z');
  let record: ElicitationRecord = emptyRecord('FEATURE-001');
  for (const question of blocking) {
    const value = question.options[0] ?? 'answered by the integration fixture';
    const next = recordAnswer(record, QUESTION_BANK, question.id, value, 'user', now);
    if (!next.ok) throw new Error(`fixture answer rejected for ${question.id}: ${JSON.stringify(next.error)}`);
    record = next.record;
  }
  const file = elicitationRecordPath(root, 'FEATURE-001');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(record, null, 2), 'utf8');
}

// A refused start writes no run state, so every later assertion would read an
// empty snapshot. Failing here names the gate instead.
async function startRun(root: string): Promise<void> {
  const started = await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
  expect(started, 'feature start must pass the clarification gate').toMatchObject({ ok: true });
}

async function setupFeature(): Promise<{ root: string; marker: string; script: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'run-snapshot-int-'));
  const marker = path.join(root, '.done');
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.writeFile(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');

  const script = path.join(root, 'check.js');
  await fs.writeFile(
    script,
    [
      'const fs = require("node:fs");',
      `if (!fs.existsSync(${JSON.stringify(marker)})) {`,
      '  console.error("AssertionError: expected marker to exist (target not implemented)");',
      '  process.exit(1);',
      '}',
      'process.exit(0);',
    ].join('\n'),
  );

  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'dashboard-int',
      stack: ['node-typescript'],
      commands: { test: [['node', script]] },
    }),
  );
  await scaffoldSpecification({
    id: 'FEATURE-001',
    title: 'Dashboard snapshot',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });
  await answerBlockingQuestions(root);
  const planDir = path.join(root, 'docs', 'plans', 'FEATURE-001');
  await fs.mkdir(planDir, { recursive: true });
  const task = (id: string) => ({
    id,
    description: `Implement ${id}`,
    acceptanceCriteria: [`${id} works`],
    verification: { command: ['node', script], expectedStatus: 'passed' },
    dependencies: [],
    likelyFiles: [`src/${id}.ts`],
    estimatedScope: 's',
    risk: 'low',
  });
  await fs.writeFile(
    path.join(planDir, 'plan.json'),
    JSON.stringify({ featureId: 'FEATURE-001', tasks: [task('TASK-001')], edges: [], verticalSlices: [['TASK-001']] }, null, 2),
  );
  return { root, marker, script };
}

describe('collectRunSnapshots isolates a run whose builders throw', () => {
  it('the failing run is skipped with its error, and the healthy run is still collected', async () => {
    const { root } = await setupFeature();
    await startRun(root);
    await saveFeatureRunState(root, {
      schemaVersion: FEATURE_RUN_SCHEMA_VERSION,
      featureId: 'FEATURE-002',
      createdAt: '2026-12-12T10:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
      tasks: { 'TASK-1': { taskId: 'TASK-1', phase: 'green', records: [] } },
    } satisfies FeatureRunState);
    const actual = await vi.importActual<typeof NextActionModule>('../workflows/next-action.js');
    vi.mocked(computeNextAction).mockImplementation(async (args) => {
      if (args.featureId === 'FEATURE-002') throw new Error('next action exploded');
      return actual.computeNextAction(args);
    });
    try {
      const result = await collectRunSnapshots(root);
      expect(result.status).toBe('partial');
      expect(result.items.map((run) => run.featureId)).toEqual(['FEATURE-001']);
      expect(result.reason).toBe('skipped 1 run(s): FEATURE-002: unexpected error: next action exploded');
    } finally {
      vi.mocked(computeNextAction).mockImplementation(actual.computeNextAction);
    }
  });
});

describe('collectRunSnapshots over real kit records', () => {
  it('after start: task.red, plan total 1, nothing completed, journal chain verified', async () => {
    const { root } = await setupFeature();
    await startRun(root);

    const result = await collectRunSnapshots(root);
    expect(result.status).toBe('ok');
    const run = result.items[0];
    expect(run?.featureId).toBe('FEATURE-001');
    expect(run?.requiredAction).toBe('task.red');
    expect(run?.taskId).toBe('TASK-001');
    expect(run?.tasks.counts).toEqual({ total: 1, completed: 0, running: 0, pending: 1 });
    expect(run?.journal.status).toBe('ok');
    expect(run?.journal.anchor).toBe('match');
    // The snapshot must echo the journal itself, not a guessed event name.
    const journal = await readJournal(root, 'FEATURE-001');
    if (!journal.ok) throw new Error(journal.error.message);
    const last = journal.value[journal.value.length - 1];
    expect(run?.journal.eventCount).toBe(journal.value.length);
    expect(run?.journal.lastEventKind).toBe(last?.kind);
    expect(run?.journal.lastEventAt).toBe(last?.ts);
  });

  it('after every phase of the only task: feature.verify with the task completed', async () => {
    const { root, marker } = await setupFeature();
    const opts = { featureId: 'FEATURE-001', projectRoot: root, taskId: 'TASK-001' } as const;
    await startRun(root);
    await runTddPhase({ ...opts, phase: 'red' });
    await fs.writeFile(marker, 'implemented\n', 'utf8');
    await runTddPhase({ ...opts, phase: 'green' });
    await runTddPhase({ ...opts, phase: 'refactor' });

    const run = (await collectRunSnapshots(root)).items[0];
    expect(run?.requiredAction).toBe('feature.verify');
    expect(run?.tasks.counts).toEqual({ total: 1, completed: 1, running: 0, pending: 0 });
    expect(run?.journal.anchor).toBe('match');
  });
});

describe('run sections over real kit records (D2)', () => {
  const opts = { featureId: 'FEATURE-001', taskId: 'TASK-001' } as const;

  it('after red: the task is running, its red check is fresh and carries the verification record', async () => {
    const { root, script } = await setupFeature();
    await startRun(root);
    await runTddPhase({ ...opts, projectRoot: root, phase: 'red' });
    const task = (await collectRunSnapshots(root)).items[0]?.tasks.items[0];
    expect(task).toMatchObject({
      id: 'TASK-001',
      description: 'Implement TASK-001',
      dependencies: [],
      blockedBy: [],
      state: 'running',
      // The state advances past a passed red gate, so the task now sits at green.
      phase: 'green',
      reason: null,
      active: true,
    });
    const check = task?.checks[0];
    expect(check).toMatchObject({ phase: 'red', freshness: 'fresh', command: ['node', script] });
    expect(check?.exit).toEqual({ kind: 'nonzero', classification: expect.any(String) });
    expect(check?.evidenceRef).toMatch(/FEATURE-001\.json#record=0$/);
    expect(check?.diffFingerprint).toMatch(/^sha256:/);
  });

  it('after the full cycle: verified, with the completion-gating refactor check fresh', async () => {
    const { root, marker } = await setupFeature();
    await startRun(root);
    await runTddPhase({ ...opts, projectRoot: root, phase: 'red' });
    await fs.writeFile(marker, 'implemented\n', 'utf8');
    await runTddPhase({ ...opts, projectRoot: root, phase: 'green' });
    await runTddPhase({ ...opts, projectRoot: root, phase: 'refactor' });
    const task = (await collectRunSnapshots(root)).items[0]?.tasks.items[0];
    expect(task?.state).toBe('verified');
    expect(task?.phase).toBe('completed');
    expect(task?.checks.map((c) => c.phase)).toEqual(['red', 'green', 'refactor']);
    expect(task?.checks.at(-1)?.freshness).toBe('fresh');
  });

  it('a planned file that changes after completion: the task is blocked as stale and every check against it reads stale', async () => {
    const { root, marker } = await setupFeature();
    await startRun(root);
    await runTddPhase({ ...opts, projectRoot: root, phase: 'red' });
    await fs.writeFile(marker, 'implemented\n', 'utf8');
    await runTddPhase({ ...opts, projectRoot: root, phase: 'green' });
    await runTddPhase({ ...opts, projectRoot: root, phase: 'refactor' });
    await fs.mkdir(path.join(root, 'src'), { recursive: true });
    await fs.writeFile(path.join(root, 'src', 'TASK-001.ts'), 'export {};\n', 'utf8');
    const task = (await collectRunSnapshots(root)).items[0]?.tasks.items[0];
    expect(task?.state).toBe('blocked');
    expect(task?.reason).toContain('evidence stale');
    expect(task?.checks.map((c) => c.freshness)).toEqual(['stale', 'stale', 'stale']);
  });

  it('checkpoint verifies and is in sync after a save; a state file edited outside the kit is partial, not in sync', async () => {
    const { root } = await setupFeature();
    await startRun(root);
    const saved = (await collectRunSnapshots(root)).items[0]?.checkpoint;
    expect(saved).toMatchObject({ status: 'ok', inSync: true });
    expect(typeof saved?.savedAt).toBe('string');

    const statePath = featureRunPath(root, 'FEATURE-001');
    const raw = JSON.parse(await fs.readFile(statePath, 'utf8')) as Record<string, unknown>;
    raw.updatedAt = '2000-01-01T00:00:00.000Z';
    await fs.writeFile(statePath, JSON.stringify(raw, null, 2), 'utf8');
    const edited = (await collectRunSnapshots(root)).items[0]?.checkpoint;
    expect(edited).toMatchObject({ status: 'partial', inSync: false });
    expect(edited?.reason).toContain('changed outside the kit');
  });

  it('events: ordered by seq, ending at the journal tail, with identity fields only and no payload', async () => {
    const { root, marker } = await setupFeature();
    await startRun(root);
    await runTddPhase({ ...opts, projectRoot: root, phase: 'red' });
    await fs.writeFile(marker, 'implemented\n', 'utf8');
    await runTddPhase({ ...opts, projectRoot: root, phase: 'green' });
    const run = (await collectRunSnapshots(root)).items[0];
    const journal = await readJournal(root, 'FEATURE-001');
    if (!journal.ok) throw new Error(journal.error.message);
    const seqs = run?.events.items.map((i) => i.seq) ?? [];
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(run?.events.items.length).toBe(Math.min(20, journal.value.length));
    expect(run?.events.items.at(-1)).toEqual({
      seq: journal.value.at(-1)?.seq,
      ts: journal.value.at(-1)?.ts,
      kind: journal.value.at(-1)?.kind,
      actorKind: journal.value.at(-1)?.actor.kind,
      taskId: journal.value.at(-1)?.taskId ?? null,
      hash: journal.value.at(-1)?.hash,
    });
    for (const item of run?.events.items ?? []) expect(Object.keys(item).sort()).toEqual(['actorKind', 'hash', 'kind', 'seq', 'taskId', 'ts']);
  });

  it('governance: only governance kinds, and partial because policy decisions are not persisted', async () => {
    const { root } = await setupFeature();
    await startRun(root);
    const governance = (await collectRunSnapshots(root)).items[0]?.governance;
    expect(governance?.status).toBe('partial');
    expect(governance?.reason).toContain('not persisted');
    expect(governance?.items.map((i) => i.kind)).toContain('criteria.locked');
    expect(governance?.items.every((i) => GOVERNANCE_KINDS.has(i.kind))).toBe(true);
  });
});
