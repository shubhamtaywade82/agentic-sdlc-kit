// packages/core/src/dashboard/run-snapshot.integration.test.ts
//
// End-to-end over REAL kit records: a plan on disk, a run started and driven
// through its TDD phases by the kit's own engine. The snapshot must report
// what the gates recorded: the required action, the plan's total, and the
// journal chain — and nothing else.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { runTddPhase, startFeatureRun } from '../workflows/feature-workflow.js';
import { readJournal } from '../workflows/journal.js';
import { collectRunSnapshots } from './run-snapshot.js';

async function setupFeature(): Promise<{ root: string; marker: string }> {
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
  return { root, marker };
}

describe('collectRunSnapshots over real kit records', () => {
  it('after start: task.red, plan total 1, nothing completed, journal chain verified', async () => {
    const { root } = await setupFeature();
    await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });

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
    await startFeatureRun({ featureId: 'FEATURE-001', projectRoot: root });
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
