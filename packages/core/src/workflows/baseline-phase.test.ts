// KIT-024 — baseline evidence for refactor stories (ADR-0041).
//
// A refactor story runs Baseline (full profile) then Refactor. The baseline
// verdict must be real evidence: recorded only while the criteria lock and the
// control pins hold, carrying its verification and the tree state it judged,
// so the completion chain can accept it. The post-refactor check of a refactor
// story is the full profile too, not the task's own command.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import { exemptionPath } from '../elicitation/clarification.js';
import {
  finalizeFeatureRun,
  getFeatureRunState,
  runTddPhase,
  startFeatureRun,
} from './feature-workflow.js';
import { readJournal } from './journal.js';
import { computeNextAction } from './next-action.js';

const FEATURE = 'FEATURE-001';
const TASK = 'TASK-001';

interface RefactorProject {
  readonly root: string;
  readonly planFile: string;
  /** While this file exists the full-profile check fails; the task's own command never reads it. */
  readonly profileBreaker: string;
  /** While this file exists the task's own command fails; the profile never reads it. */
  readonly taskBreaker: string;
  readonly taskScript: string;
  readonly profileScript: string;
}

async function exemptFromClarification(root: string): Promise<void> {
  const file = exemptionPath(root, FEATURE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId: FEATURE, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}

function failWhenPresent(marker: string): string {
  return [
    'const fs = require("node:fs");',
    `if (fs.existsSync(${JSON.stringify(marker)})) {`,
    '  console.error("AssertionError: breaker present");',
    '  process.exit(1);',
    '}',
    'process.exit(0);',
  ].join('\n');
}

async function setupRefactorProject(storyKind: 'refactor' | 'feature' = 'refactor'): Promise<RefactorProject> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-baseline-'));
  await exemptFromClarification(root);
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'src', 'TASK-001.ts'), 'export const value = 1;\n');
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.writeFile(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');

  const profileBreaker = path.join(root, '.break-profile');
  const taskBreaker = path.join(root, '.break-task');
  const profileScript = path.join(root, 'profile-check.js');
  const taskScript = path.join(root, 'task-check.js');
  await fs.writeFile(profileScript, failWhenPresent(profileBreaker));
  await fs.writeFile(taskScript, failWhenPresent(taskBreaker));

  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'test-baseline',
      stack: ['node-typescript'],
      commands: { test: [['node', profileScript]] },
    }),
  );

  await scaffoldSpecification({
    id: FEATURE,
    title: 'Baseline evidence',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });

  const planDir = path.join(root, 'docs', 'plans', FEATURE);
  await fs.mkdir(planDir, { recursive: true });
  const planFile = path.join(planDir, 'plan.json');
  await fs.writeFile(
    planFile,
    JSON.stringify(
      {
        featureId: FEATURE,
        storyKind,
        ...(storyKind === 'refactor' ? { checksBefore: 'verify report vr-001 passed at 2026-12-19T10:00:00Z' } : {}),
        tasks: [
          {
            id: TASK,
            description: 'Restructure without behavior change',
            acceptanceCriteria: ['TASK-001 keeps behavior'],
            verification: { command: ['node', taskScript], expectedStatus: 'passed' },
            dependencies: [],
            likelyFiles: ['src/TASK-001.ts'],
            estimatedScope: 's',
            risk: 'low',
          },
        ],
        edges: [],
        verticalSlices: [[TASK]],
      },
      null,
      2,
    ),
  );
  return { root, planFile, profileBreaker, taskBreaker, taskScript, profileScript };
}

const base = (p: RefactorProject) => ({ featureId: FEATURE, projectRoot: p.root });

async function taskRecords(p: RefactorProject) {
  const state = await getFeatureRunState(p.root, FEATURE);
  if (!state.ok) throw new Error(state.error.message);
  return state.value.tasks[TASK]!;
}

describe('KIT-024 baseline evidence', () => {
  it('a refactor story starts in baseline', async () => {
    const p = await setupRefactorProject();
    try {
      const started = await startFeatureRun(base(p));
      expect(started.ok).toBe(true);
      expect((await taskRecords(p)).phase).toBe('baseline');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('records the baseline with its verification and the tree state it judged', async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      const res = await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' });
      expect(res.ok).toBe(true);

      const task = await taskRecords(p);
      expect(task.phase).toBe('refactor');
      const record = task.records.at(-1)!;
      expect(record.phase).toBe('baseline');
      expect(record.status).toBe('passed');
      expect(record.verification).toBeDefined();
      expect(record.verification?.classification).toBeNull();
      expect(record.verification?.taskId).toBe(TASK);
      expect(record.verification?.command).toContain(p.profileScript);
      expect(record.headSha).toBeTruthy();
      expect(record.diffFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(record.outputReference).toContain(`feature-runs/${FEATURE}.json`);
      expect(record.result).toBe('PASS');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('journals the baseline with its verification, binding and profile provenance', async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' });
      const journal = await readJournal(p.root, FEATURE);
      expect(journal.ok).toBe(true);
      if (!journal.ok) return;
      const event = journal.value.find((e) => e.kind === 'phase.recorded' && e.payload['phase'] === 'baseline');
      expect(event).toBeDefined();
      expect(event?.payload['verification']).toBeDefined();
      expect(event?.payload['headSha']).toBeTruthy();
      expect(event?.payload['diffFingerprint']).toMatch(/^sha256:/);
      expect(event?.payload['evidenceId']).toMatch(/^[0-9a-f]{64}$/);
      expect(event?.payload['profile']).toEqual({ path: '.ai-kit/project.yml', commands: [['node', p.profileScript]] });
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('a failed baseline is a rejected, classified attempt journaled as phase.failed', async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      await fs.writeFile(p.profileBreaker, '');
      const res = await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' });
      expect(res.ok).toBe(false);

      const task = await taskRecords(p);
      expect(task.phase).toBe('baseline');
      const record = task.records.at(-1)!;
      expect(record.status).toBe('failed');
      expect(record.verification?.classification).toBe('unclassified');
      expect(record.diffFingerprint).toMatch(/^sha256:/);

      const journal = await readJournal(p.root, FEATURE);
      if (!journal.ok) throw new Error('journal unreadable');
      const baselineEvents = journal.value.filter((e) => e.payload['phase'] === 'baseline');
      expect(baselineEvents.map((e) => e.kind)).toEqual(['phase.failed']);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('refuses the baseline when the plan changed after start (control pins)', async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      const plan = JSON.parse(await fs.readFile(p.planFile, 'utf8')) as { tasks: Array<{ description: string }> };
      plan.tasks[0]!.description = 'Edited after the run pinned the plan';
      await fs.writeFile(p.planFile, JSON.stringify(plan, null, 2));

      const res = await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' });
      expect(res.ok).toBe(false);
      const task = await taskRecords(p);
      expect(task.phase).toBe('baseline');
      expect(task.records).toHaveLength(0);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('a refactor story completes through baseline then refactor', async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      expect((await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' })).ok).toBe(true);
      expect((await runTddPhase({ ...base(p), taskId: TASK, phase: 'refactor' })).ok).toBe(true);
      const result = await finalizeFeatureRun(base(p));
      if (!result.ok) throw new Error(result.error.message);
      expect(result.value.status).toBe('passed');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it("a refactor story's post-refactor check is the full profile, not the task command", async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' });
      // The refactor broke something only the full profile sees.
      await fs.writeFile(p.profileBreaker, '');
      const res = await runTddPhase({ ...base(p), taskId: TASK, phase: 'refactor' });
      expect(res.ok).toBe(false);
      const task = await taskRecords(p);
      expect(task.phase).toBe('refactor');
      expect(task.records.at(-1)?.verification?.command).toContain(p.profileScript);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('a feature story keeps the task-scoped refactor check', async () => {
    const p = await setupRefactorProject('feature');
    try {
      await startFeatureRun(base(p));
      await fs.writeFile(p.taskBreaker, '');
      await runTddPhase({ ...base(p), taskId: TASK, phase: 'red' });
      await fs.rm(p.taskBreaker);
      await runTddPhase({ ...base(p), taskId: TASK, phase: 'green' });
      // Only the profile is broken: a feature story's refactor runs the task command, so it passes.
      await fs.writeFile(p.profileBreaker, '');
      const res = await runTddPhase({ ...base(p), taskId: TASK, phase: 'refactor' });
      expect(res.ok).toBe(true);
      expect((await taskRecords(p)).records.at(-1)?.verification?.command).toEqual(['node', p.taskScript]);
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });

  it('KIT-026: a refactor story asks for task.baseline, with the CLI and MCP routes to it', async () => {
    const p = await setupRefactorProject();
    try {
      await startFeatureRun(base(p));
      const next = await computeNextAction(base(p));
      if (!next.ok) throw new Error(next.error.message);
      expect(next.value.requiredAction).toBe('task.baseline');
      expect(next.value.phase).toBe('baseline');
      expect(next.value.nextInvocation).toBe(`kit feature ${FEATURE} baseline ${TASK}`);
      expect(next.value.nextTool).toEqual({ name: 'kit_workflow', input: { featureId: FEATURE, operation: 'advance' } });

      await runTddPhase({ ...base(p), taskId: TASK, phase: 'baseline' });
      const after = await computeNextAction(base(p));
      if (!after.ok) throw new Error(after.error.message);
      expect(after.value.requiredAction).toBe('task.refactor');
    } finally {
      await fs.rm(p.root, { recursive: true, force: true });
    }
  });
});
