// SPEC T1.4 — evidence must be bound to the change it judged.
//
// The final passing check for a task must carry the head SHA and the
// canonical diff fingerprint of the task's relevant files. If those
// files change after the check, completion must refuse the stale
// evidence instead of treating the old green run as proof.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import {
  finalizeFeatureRun,
  getFeatureRunState,
  runTddPhase,
  startFeatureRun,
} from './feature-workflow.js';
import { exemptionPath } from '../elicitation/clarification.js';

interface BoundProject {
  readonly root: string;
  readonly marker: string;
  readonly relevant: string;
}

/** The fixture feature predates the clarification gate: a human exemption stands in for its answers. */
async function exemptFromClarification(root: string, featureId: string): Promise<void> {
  const file = exemptionPath(root, featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}

async function setupProject(): Promise<BoundProject> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-evidence-stale-'));
  await exemptFromClarification(root, 'FEATURE-001');
  const marker = path.join(root, '.done');
  const relevant = path.join(root, 'src', 'TASK-001.ts');

  await fs.mkdir(path.dirname(relevant), { recursive: true });
  await fs.writeFile(relevant, 'export const value = 1;\n');
  await fs.mkdir(path.join(root, '.git'), { recursive: true });
  await fs.writeFile(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');

  const script = path.join(root, 'check.js');
  await fs.writeFile(
    script,
    [
      'const fs = require("node:fs");',
      `const marker = ${JSON.stringify(marker)};`,
      'if (!fs.existsSync(marker)) {',
      '  console.error("AssertionError: expected marker to exist");',
      '  process.exit(1);',
      '}',
      'process.exit(0);',
    ].join('\n'),
  );

  const aiKitDir = path.join(root, '.ai-kit');
  await fs.mkdir(aiKitDir, { recursive: true });
  await fs.writeFile(
    path.join(aiKitDir, 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'test-evidence-stale',
      stack: ['node-typescript'],
      commands: { test: [['node', script]] },
    }),
  );

  await scaffoldSpecification({
    id: 'FEATURE-001',
    title: 'Evidence binding',
    targetDir: path.join(root, 'docs', 'specifications', 'features'),
  });

  const planDir = path.join(root, 'docs', 'plans', 'FEATURE-001');
  await fs.mkdir(planDir, { recursive: true });
  await fs.writeFile(
    path.join(planDir, 'plan.json'),
    JSON.stringify(
      {
        featureId: 'FEATURE-001',
        tasks: [
          {
            id: 'TASK-001',
            description: 'Bind evidence',
            acceptanceCriteria: ['TASK-001 works'],
            verification: { command: ['node', script], expectedStatus: 'passed' },
            dependencies: [],
            likelyFiles: ['src/TASK-001.ts'],
            estimatedScope: 's',
            risk: 'low',
          },
        ],
        edges: [],
        verticalSlices: [['TASK-001']],
      },
      null,
      2,
    ),
  );

  return { root, marker, relevant };
}

async function completeTask(project: BoundProject): Promise<void> {
  const base = { featureId: 'FEATURE-001', projectRoot: project.root };
  await startFeatureRun(base);
  await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });
  await fs.writeFile(project.marker, '');
  await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });
  await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'refactor' });
}

describe('SPEC T1.4 — evidence freshness', () => {
  it('stamps every check with a head SHA, diff fingerprint, result, and output reference', async () => {
    const project = await setupProject();
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: project.root };
      await startFeatureRun(base);
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });

      const state = await getFeatureRunState(project.root, 'FEATURE-001');
      expect(state.ok).toBe(true);
      if (!state.ok) return;
      const record = state.value.tasks['TASK-001']?.records.at(-1);
      expect(record?.headSha).toBeTruthy();
      expect(record?.diffFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(record?.result).toBe('FAIL');
      expect(record?.outputReference).toContain('feature-runs/FEATURE-001.json');
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });

  it('refuses completion when a relevant file changed after the final check', async () => {
    const project = await setupProject();
    try {
      await completeTask(project);
      await fs.writeFile(project.relevant, 'export const value = 2;\n');

      const result = await finalizeFeatureRun({
        featureId: 'FEATURE-001',
        projectRoot: project.root,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.message).toContain('stale');
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });

  it('completes while the relevant files still match the final check', async () => {
    const project = await setupProject();
    try {
      await completeTask(project);
      const result = await finalizeFeatureRun({
        featureId: 'FEATURE-001',
        projectRoot: project.root,
      });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value.status).toBe('passed');
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });
});
