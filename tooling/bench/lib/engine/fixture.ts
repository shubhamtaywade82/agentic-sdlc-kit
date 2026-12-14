// tooling/bench/lib/engine/fixture.ts
//
// Materializes an isolated workspace for one bench task: template copy, generated
// spec and plan (the ticket the agent works from), and the pinned expected solution
// the verification judges against.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { BenchTaskDef as TaskDef } from '../suite.js';
import { specMarkdown } from './spec.js';

/** The run id convention per workflow kind (all match /^[A-Z]+-[0-9]{3,}$/). */
export function runIdFor(workflow: TaskDef['workflow']): string {
  switch (workflow) {
    case 'feature':
      return 'FEATURE-001';
    case 'fix':
      return 'BUG-001';
    case 'refactor':
      return 'REFACTOR-001';
  }
}

/** Verification command per stack (declared in the plan; the template
 * workspace ships the matching script). */
function verificationCommandFor(stack: TaskDef['stack']): string[] {
  switch (stack) {
    case 'node-typescript':
      return ['node', 'verify.js'];
    case 'python':
      return ['python3', 'verify.py'];
  }
}

function templateDir(root: string, stack: TaskDef['stack']): string {
  return path.join(root, 'tooling', 'bench', 'templates', stack);
}

async function copyDir(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) await copyDir(from, to);
    else await fs.copyFile(from, to);
  }
}

function planJson(task: TaskDef, runId: string): string {
  const plan = {
    featureId: runId,
    tasks: [
      {
        id: 'TASK-001',
        description: task.title,
        acceptanceCriteria: [...task.acceptanceCriteria],
        verification: { command: verificationCommandFor(task.stack), expectedStatus: 'passed' },
        dependencies: [],
        likelyFiles: ['.bench/solution.txt'],
        estimatedScope: 's',
        risk: 'low',
      },
    ],
    edges: [],
    verticalSlices: [['TASK-001']],
  };
  return JSON.stringify(plan, null, 2);
}

export async function materializeWorkspace(
  root: string,
  task: TaskDef,
  dest: string,
): Promise<void> {
  await copyDir(templateDir(root, task.stack), dest);
  const runId = runIdFor(task.workflow);
  const specDir = path.join(dest, 'docs', 'specifications', 'features', runId);
  const planDir = path.join(dest, 'docs', 'plans', runId);
  await fs.mkdir(specDir, { recursive: true });
  await fs.mkdir(planDir, { recursive: true });
  await fs.writeFile(path.join(specDir, 'SPEC.md'), specMarkdown(task, runId), 'utf8');
  await fs.writeFile(path.join(planDir, 'plan.json'), planJson(task, runId), 'utf8');
  const benchDir = path.join(dest, '.bench');
  await fs.mkdir(benchDir, { recursive: true });
  await fs.writeFile(path.join(benchDir, 'expected.txt'), `${task.expected}\n`, 'utf8');
}
