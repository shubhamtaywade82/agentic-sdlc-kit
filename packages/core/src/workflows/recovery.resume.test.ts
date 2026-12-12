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
      const checkpointExists = await fs.stat(checkpointPath).then(
        () => true,
        () => false,
      );
      expect(checkpointExists).toBe(true);
      if (!checkpointExists) return;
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

// --- Application workflow recovery (SPEC §13.3, T1.5k kit side) ---

import { recoverApplicationWorkflow, saveApplicationWorkflow } from './application/persistence.js';

interface AppPersistence {
  readonly schemaVersion: 1;
  readonly state: {
    readonly schemaVersion: 1;
    readonly runId: string;
    readonly status: string;
    readonly stage: string;
    readonly stageHistory: ReadonlyArray<{ readonly stage: string; readonly enteredAt: string }>;
    readonly revisions: readonly unknown[];
  };
  readonly context: { readonly openDecisions: readonly unknown[] };
  readonly changeLog: readonly unknown[];
}

const APP_ENTRY = {
  id: 'chg-001',
  at: '2026-01-01T00:00:00.000Z',
  kind: 'stage-entered',
  summary: 'entered intake',
} as const;

function appPersistence(stage: string): AppPersistence {
  return {
    schemaVersion: 1,
    state: {
      schemaVersion: 1,
      runId: 'RUN-001',
      status: 'in_progress',
      stage,
      stageHistory: [{ stage, enteredAt: '2026-01-01T00:00:00.000Z' }],
      revisions: [],
    },
    context: { openDecisions: [] },
    changeLog: [],
  };
}

describe('application workflow recovery (SPEC §13.3)', () => {
  it('returns a healthy state unchanged with no archive', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const saved = await saveApplicationWorkflow(root, appPersistence('intake') as never, { ...APP_ENTRY });
      expect(saved.ok).toBe(true);
      const r = await recoverApplicationWorkflow(root);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.archivedPath).toBeNull();
      expect(r.value.persistence.state.stage).toBe('intake');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('restores a corrupt state from its verified checkpoint and archives the corruption', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const saved = await saveApplicationWorkflow(root, appPersistence('planning') as never, { ...APP_ENTRY });
      expect(saved.ok).toBe(true);
      const corrupt = '{"schemaVersion":1,"state":';
      await fs.writeFile(saved.value ?? `${root}/.ai-kit/state/application-workflow.json`, corrupt, 'utf8');

      const r = await recoverApplicationWorkflow(root);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.persistence.state.stage).toBe('planning');
      expect(r.value.archivedPath).toBeTruthy();
      if (r.value.archivedPath) {
        expect(await fs.readFile(r.value.archivedPath, 'utf8')).toBe(corrupt);
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('refuses recovery without a verified checkpoint and overwrites nothing', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const saved = await saveApplicationWorkflow(root, appPersistence('review') as never, { ...APP_ENTRY });
      expect(saved.ok).toBe(true);
      const target = saved.value ?? `${root}/.ai-kit/state/application-workflow.json`;
      const corrupt = '{"schemaVersion":1,"state":';
      await fs.writeFile(target, corrupt, 'utf8');
      // Tamper the checkpoint so its digest no longer verifies.
      const checkpointPath = `${target}.checkpoint`;
      const checkpoint = JSON.parse(await fs.readFile(checkpointPath, 'utf8')) as { stateDigest: string };
      checkpoint.stateDigest = `sha256:${'0'.repeat(64)}`;
      await fs.writeFile(checkpointPath, JSON.stringify(checkpoint, null, 2));

      const r = await recoverApplicationWorkflow(root);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.message).toMatch(/checkpoint|digest/i);
      expect(await fs.readFile(target, 'utf8')).toBe(corrupt);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('treats a missing state as not-found, not recovery', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const r = await recoverApplicationWorkflow(root);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.message).toMatch(/no application workflow|not found|failed to load/i);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

// --- Interruption proofs (SPEC §6.3 / §13.4, T1.5k kit side) ---

describe('interruption and resume (SPEC §13.4)', () => {
  it('an interrupted save (checkpoint lost) heals: the load reads the main file and the next save re-checkpoints', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: root };
      await startFeatureRun(base);
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });

      // Interrupted: the checkpoint never landed (or was lost).
      await fs.rm(featureRunCheckpointPath(root, 'FEATURE-001'), { force: true });

      const loaded = await getFeatureRunState(root, 'FEATURE-001');
      expect(loaded.ok).toBe(true);
      if (loaded.ok) expect(loaded.value.tasks['TASK-001']?.phase).toBe('green');

      // The next transition re-checkpoints.
      await fs.writeFile(project.marker, '');
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });
      const checkpoint = await readFeatureRunCheckpoint(root, 'FEATURE-001');
      expect(checkpoint.ok).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a stale checkpoint never shadows a newer main file', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: root };
      await startFeatureRun(base);
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });
      const checkpointPath = featureRunCheckpointPath(root, 'FEATURE-001');
      const checkpointExists = await fs.stat(checkpointPath).then(
        () => true,
        () => false,
      );
      expect(checkpointExists).toBe(true);
      if (!checkpointExists) return;
      const staleBytes = await fs.readFile(checkpointPath, 'utf8');

      await fs.writeFile(project.marker, '');
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });

      // The stale checkpoint returns after the newer save.
      await fs.writeFile(featureRunCheckpointPath(root, 'FEATURE-001'), staleBytes);

      const loaded = await getFeatureRunState(root, 'FEATURE-001');
      expect(loaded.ok).toBe(true);
      if (loaded.ok) expect(loaded.value.tasks['TASK-001']?.phase).toBe('refactor');

      // Recovery finds a healthy state and never rolls it back.
      const recovered = await recoverFeatureRunState(root, 'FEATURE-001');
      expect(recovered.ok).toBe(true);
      if (recovered.ok) {
        expect(recovered.value.state.tasks['TASK-001']?.phase).toBe('refactor');
        expect(recovered.value.archivedPath).toBeNull();
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('a failed phase attempt resumes at the exact phase', async () => {
    const project = await setupProject();
    const root = project.root;
    try {
      const base = { featureId: 'FEATURE-001', projectRoot: root };
      await startFeatureRun(base);
      await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'red' });

      // Intervening crash: the implementation is gone when green runs.
      const failed = await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });
      expect(failed.ok).toBe(false);

      const afterCrash = await getFeatureRunState(root, 'FEATURE-001');
      expect(afterCrash.ok).toBe(true);
      if (afterCrash.ok) expect(afterCrash.value.tasks['TASK-001']?.phase).toBe('green');

      // Resumed: the same phase runs again and now advances.
      await fs.writeFile(project.marker, '');
      const resumed = await runTddPhase({ ...base, taskId: 'TASK-001', phase: 'green' });
      expect(resumed.ok).toBe(true);
      if (resumed.ok) expect(resumed.value.tasks['TASK-001']?.phase).toBe('refactor');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
