// #401 — a completed task whose final check went stale must be re-runnable.
//
// TASK-002 changes a file TASK-001 also lists. TASK-001's final check (refactor) then no longer
// matches the tree, so completion refuses it as stale. The refusal tells the user to re-run the
// final check, so the run must reopen that one task at refactor and record the check again against
// the current files. A task whose check still matches has nothing to re-run and is refused.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { computeNextAction } from './next-action.js';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import {
  finalizeFeatureRun,
  getFeatureRunState,
  runTddPhase,
  startFeatureRun,
} from './feature-workflow.js';
import { exemptionPath } from '../elicitation/clarification.js';

const FEATURE = 'FEATURE-001';

interface Project {
  readonly root: string;
  readonly shared: string;
  readonly marker1: string;
  readonly marker2: string;
}

async function exemptFromClarification(root: string): Promise<void> {
  const file = exemptionPath(root, FEATURE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = {
    schemaVersion: 1,
    featureId: FEATURE,
    reason: 'fixture predates the gate',
    exemptedBy: 'human',
  };
  await fs.writeFile(file, JSON.stringify(body));
}

/** A check that passes once its marker exists: the red/green switch for one task. */
async function markerScript(file: string, marker: string): Promise<void> {
  await fs.writeFile(
    file,
    [
      'const fs = require("node:fs");',
      `if (!fs.existsSync(${JSON.stringify(marker)})) {`,
      '  console.error("AssertionError: expected marker to exist");',
      '  process.exit(1);',
      '}',
      'process.exit(0);',
    ].join('\n'),
  );
}

async function setupProject(): Promise<Project> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-evidence-rerun-'));
  await exemptFromClarification(root);
  const shared = path.join(root, 'src', 'shared.ts');
  const marker1 = path.join(root, '.done-1');
  const marker2 = path.join(root, '.done-2');

  await fs.mkdir(path.dirname(shared), { recursive: true });
  await fs.writeFile(shared, 'export const value = 1;\n');
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.writeFile(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');

  const check1 = path.join(root, 'check-1.js');
  const check2 = path.join(root, 'check-2.js');
  const pass = path.join(root, 'pass.js');
  await markerScript(check1, marker1);
  await markerScript(check2, marker2);
  await fs.writeFile(pass, 'process.exit(0);\n');

  const aiKitDir = path.join(root, '.ai-kit');
  await fs.mkdir(aiKitDir, { recursive: true });
  await fs.writeFile(
    path.join(aiKitDir, 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'test-evidence-rerun',
      stack: ['node-typescript'],
      commands: { test: [['node', pass]] },
    }),
  );

  await scaffoldSpecification({
    id: FEATURE,
    title: 'Evidence re-run',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });

  const planDir = path.join(root, 'docs', 'plans', FEATURE);
  await fs.mkdir(planDir, { recursive: true });
  const task = (id: string, script: string, dependencies: string[]) => ({
    id,
    description: `Task ${id}`,
    acceptanceCriteria: [`${id} works`],
    verification: { command: ['node', script], expectedStatus: 'passed' },
    dependencies,
    likelyFiles: ['src/shared.ts'],
    estimatedScope: 's',
    risk: 'low',
  });
  await fs.writeFile(
    path.join(planDir, 'plan.json'),
    JSON.stringify(
      {
        featureId: FEATURE,
        tasks: [task('TASK-001', check1, []), task('TASK-002', check2, ['TASK-001'])],
        edges: [],
        verticalSlices: [['TASK-001', 'TASK-002']],
      },
      null,
      2,
    ),
  );
  return { root, shared, marker1, marker2 };
}

/**
 * TASK-001 completes first. TASK-002 then changes the shared file during its own implementation, which
 * makes TASK-001's final check stale.
 */
async function completeBothTasksWithSharedChange(project: Project): Promise<void> {
  const base = { featureId: FEATURE, projectRoot: project.root };
  await startFeatureRun(base);
  await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });
  await fs.writeFile(project.marker1, '');
  await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });
  await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'refactor' });

  await runTddPhase({ ...base, taskId: 'TASK-002', phase: 'red' });
  await fs.writeFile(project.shared, 'export const value = 2;\n');
  await fs.writeFile(project.marker2, '');
  await runTddPhase({ ...base, taskId: 'TASK-002', phase: 'green' });
  await runTddPhase({ ...base, taskId: 'TASK-002', phase: 'refactor' });
}

describe('#401 — a stale completed task can re-run its final check', () => {
  it('reopens the stale task at refactor, and completion passes once that check is recorded again', async () => {
    const project = await setupProject();
    try {
      await completeBothTasksWithSharedChange(project);
      const base = { featureId: FEATURE, projectRoot: project.root };

      const refused = await finalizeFeatureRun(base);
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.error.message).toContain('stale');
        expect(refused.error.message).toContain(`kit feature ${FEATURE} refactor TASK-001`);
      }

      const rerun = await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'refactor' });
      expect(rerun.ok).toBe(true);

      const state = await getFeatureRunState(project.root, FEATURE);
      expect(state.ok && state.value.tasks['TASK-001']?.phase).toBe('completed');

      const finished = await finalizeFeatureRun(base);
      expect(finished.ok).toBe(true);
      if (finished.ok) expect(finished.value.status).toBe('passed');
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });

  it('refuses a re-run of a completed task whose final check still matches the tree', async () => {
    const project = await setupProject();
    try {
      await completeBothTasksWithSharedChange(project);
      const base = { featureId: FEATURE, projectRoot: project.root };
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'refactor' });

      // TASK-002 is the last task and its check is fresh, so there is nothing to re-run.
      const rerun = await runTddPhase({ ...base, taskId: 'TASK-002', phase: 'refactor' });
      expect(rerun.ok).toBe(false);
      if (!rerun.ok) expect(rerun.error.message).toContain('nothing to re-run');
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });

  it('points the next action at the stale task refactor, not at verify', async () => {
    const project = await setupProject();
    try {
      await completeBothTasksWithSharedChange(project);
      const next = await computeNextAction({ featureId: FEATURE, projectRoot: project.root });
      expect(next.ok).toBe(true);
      if (next.ok) {
        expect(next.value.requiredAction).toBe('task.refactor');
        expect(next.value.taskId).toBe('TASK-001');
        expect(next.value.phase).toBe('refactor');
      }
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });
});
