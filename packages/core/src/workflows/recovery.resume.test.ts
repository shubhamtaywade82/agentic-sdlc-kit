// SPEC T1.5 — corrupt state recovers through a verified checkpoint.
//
// A corrupt authoritative file must not be reset to an empty run. The
// explicit recovery path restores the exact checkpointed state, keeps
// the corrupt bytes for inspection, and lets the run continue from the
// phase it had reached. When no verified checkpoint exists, recovery
// refuses and leaves every file untouched.

import { createHash } from 'node:crypto';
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
import { recoverFeatureRunState } from './tdd-run-recovery.js';
import {
  featureRunCheckpointPath,
  featureRunPath,
  readFeatureRunCheckpoint,
} from './tdd-run-store.js';
import { exemptionPath } from '../elicitation/clarification.js';

interface Project {
  readonly root: string;
  readonly marker: string;
}

/** The fixture feature predates the clarification gate: a human exemption stands in for its answers. */
async function exemptFromClarification(root: string, featureId: string): Promise<void> {
  const file = exemptionPath(root, featureId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const body = { schemaVersion: 1, featureId, reason: 'fixture predates the gate', exemptedBy: 'human' };
  await fs.writeFile(file, JSON.stringify(body));
}

async function setupProject(): Promise<Project> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-recovery-resume-'));
  await exemptFromClarification(root, 'FEATURE-001');
  const marker = path.join(root, '.done');
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  await fs.writeFile(path.join(root, 'src', 'TASK-001.ts'), 'export const value = 1;\n');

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

  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(
    path.join(root, '.ai-kit', 'project.yml'),
    serializeProfileYaml({
      schemaVersion: 1,
      name: 'test-recovery-resume',
      stack: ['node-typescript'],
      commands: { test: [['node', script]] },
    }),
  );

  await scaffoldSpecification({
    id: 'FEATURE-001',
    title: 'Recovery',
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
            description: 'Recoverable task',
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
  return { root, marker };
}

describe('SPEC T1.5 — controlled recovery', () => {
  it('restores a corrupt state from its checkpoint, archives the corruption, and resumes', async () => {
    const project = await setupProject();
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: project.root };
      await startFeatureRun(base);
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });
      await fs.writeFile(project.marker, '');
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });

      const corrupt = '{"schemaVersion":2,"featureId":"FEATURE-001","tasks":';
      const statePath = featureRunPath(project.root, 'FEATURE-001');
      await fs.writeFile(statePath, corrupt);

      const recovered = await recoverFeatureRunState(project.root, 'FEATURE-001');
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) return;
      expect(recovered.value.state.tasks['TASK-001']?.phase).toBe('refactor');
      expect(recovered.value.archivedPath).toBeTruthy();
      if (recovered.value.archivedPath) {
        expect(await fs.readFile(recovered.value.archivedPath, 'utf8')).toBe(corrupt);
      }
      expect((await getFeatureRunState(project.root, 'FEATURE-001')).ok).toBe(true);

      const resumed = await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'refactor' });
      expect(resumed.ok).toBe(true);

      const finalized = await finalizeFeatureRun(base);
      expect(finalized.ok).toBe(true);
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });

  it('refuses recovery when no verified checkpoint exists and overwrites nothing', async () => {
    const project = await setupProject();
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: project.root };
      await startFeatureRun(base);
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });

      const statePath = featureRunPath(project.root, 'FEATURE-001');
      const checkpointPath = featureRunCheckpointPath(project.root, 'FEATURE-001');
      const corrupt = '{"schemaVersion":2,"featureId":"FEATURE-001","tasks":';
      await fs.writeFile(statePath, corrupt);
      const checkpointBefore = await fs.readFile(checkpointPath, 'utf8');
      const edited = JSON.parse(checkpointBefore) as { stateDigest: string };
      edited.stateDigest = `sha256:${'0'.repeat(64)}`;
      await fs.writeFile(checkpointPath, JSON.stringify(edited, null, 2));
      const tamperedCheckpoint = await fs.readFile(checkpointPath, 'utf8');

      const recovered = await recoverFeatureRunState(project.root, 'FEATURE-001');
      expect(recovered.ok).toBe(false);
      if (!recovered.ok) expect(recovered.error.message).toMatch(/checkpoint|digest/i);
      expect(await fs.readFile(statePath, 'utf8')).toBe(corrupt);
      expect(await fs.readFile(checkpointPath, 'utf8')).toBe(tamperedCheckpoint);
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });

  it('keeps the checkpoint digest stable across a reload', async () => {
    const project = await setupProject();
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: project.root };
      await startFeatureRun(base);
      const checkpoint = await readFeatureRunCheckpoint(project.root, 'FEATURE-001');
      expect(checkpoint.ok).toBe(true);
      if (!checkpoint.ok) return;
      const digest = createHash('sha256').update(JSON.stringify(checkpoint.value.state)).digest('hex');
      expect(checkpoint.value.stateDigest).toBe(digest);
    } finally {
      await fs.rm(project.root, { recursive: true, force: true });
    }
  });
});
