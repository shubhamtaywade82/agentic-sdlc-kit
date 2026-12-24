// packages/core/test-fixtures/governed-run.ts
//
// Test fixture: a governed run on a real Git repository, ready for final verification. Its key
// directory is temporary, so the user's own key is never read.
import { execFileSync } from 'node:child_process';
import { promises as fs, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Result } from '@agentic-sdlc-kit/contracts';
import { exemptionPath } from '../src/elicitation/clarification.js';
import { serializeProfileYaml } from '../src/project-profile/serializer.js';
import { scaffoldSpecification } from '../src/specification/scaffolder.js';
import { runTddPhase, startFeatureRun } from '../src/workflows/feature-workflow.js';
import type { VerdictRun } from '../src/work/issue-completion-verdict.js';

export const RUN_ID = 'FEATURE-001';
export const TASK_ID = 'TASK-001';
export const SOURCE = 'src/feature.ts';

const CHECK_SCRIPT = `
const fs = require('node:fs');
const isOn = (name) => fs.existsSync('../' + name);
if (isOn('edit')) fs.appendFileSync('${SOURCE}', '// edited by the checks\\n');
if (isOn('done') && !isOn('fail')) process.exit(0);
console.error('AssertionError: expected the feature to work');
process.exit(1);
`;

const TASK = {
  id: TASK_ID,
  description: 'Issue a verdict',
  acceptanceCriteria: ['it works'],
  verification: { command: ['node', 'check.cjs'], expectedStatus: 'passed' },
  dependencies: [],
  likelyFiles: [SOURCE],
  estimatedScope: 's',
  risk: 'low',
};
const PLAN = { featureId: RUN_ID, tasks: [TASK], edges: [], verticalSlices: [[TASK_ID]] };

export interface RunFixture {
  /** Holds the repository, the key directory and the check script's switches. */
  readonly temp: string;
  readonly run: Required<VerdictRun>;
}

export function valueOf<T>(res: Result<T>): T {
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
}

/** Switches live outside the repository, so flipping one never changes the code state. */
export const setSwitch = (temp: string, name: 'done' | 'edit' | 'fail'): void =>
  writeFileSync(path.join(temp, name), '');

export async function writeProjectFile(
  projectRoot: string,
  relPath: string,
  content: string,
): Promise<void> {
  const file = path.resolve(projectRoot, relPath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}

async function createRepository(projectRoot: string): Promise<void> {
  const write = (relPath: string, content: string) =>
    writeProjectFile(projectRoot, relPath, content);
  const stack = ['node-typescript' as const];
  const commands = { test: [['node', 'check.cjs']] };
  const profile = serializeProfileYaml({ schemaVersion: 1, name: 'fixture', stack, commands });
  const exemption = { schemaVersion: 1, featureId: RUN_ID, reason: 'fixture', exemptedBy: 'human' };
  await write(SOURCE, 'export const value = 1;\n');
  await write('check.cjs', CHECK_SCRIPT);
  await write('.ai-kit/project.yml', profile);
  await write(`docs/plans/${RUN_ID}/plan.json`, JSON.stringify(PLAN));
  await write(exemptionPath(projectRoot, RUN_ID), JSON.stringify(exemption));
  const targetDir = path.join(projectRoot, 'docs/specifications/features');
  await scaffoldSpecification({ id: RUN_ID, title: 'Signed verdict', targetDir });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: projectRoot });
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'base');
}

/** A run whose only task went through red, green and refactor. The caller removes `temp`. */
export async function createRunReadyToVerify(): Promise<RunFixture> {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-issue-verdict-'));
  const projectRoot = path.join(temp, 'repo');
  const run = { featureId: RUN_ID, projectRoot, userConfigDir: path.join(temp, 'config') };
  await createRepository(projectRoot);
  valueOf(await startFeatureRun(run));
  valueOf(await runTddPhase({ ...run, taskId: TASK_ID, phase: 'red' }));
  setSwitch(temp, 'done');
  valueOf(await runTddPhase({ ...run, taskId: TASK_ID, phase: 'green' }));
  valueOf(await runTddPhase({ ...run, taskId: TASK_ID, phase: 'refactor' }));
  return { temp, run };
}
