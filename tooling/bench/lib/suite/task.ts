// tooling/bench/lib/suite/task.ts
// Strict validation of one task entry. Checks run in the schema's fixed order; the first failure
// throws. Title, ticket and expected are checked when the task object is built, after the others.

import { str } from './check.js';
import {
  STACKS_WITH_TEMPLATES,
  SuiteError,
  WORKFLOWS,
  type BenchStack,
  type BenchTaskDef,
  type BenchWorkflow,
} from './types.js';

export interface RawTask {
  [key: string]: unknown;
}

const TASK_KEYS = [
  'id',
  'workflow',
  'stack',
  'title',
  'ticket',
  'acceptanceCriteria',
  'expected',
  'failedAttempts',
  'neverSolves',
  'holdout',
];
const WORKFLOW_SET = new Set<string>(WORKFLOWS);
const STACK_SET = new Set<string>(STACKS_WITH_TEMPLATES);

export function parseTask(raw: RawTask, index: number): BenchTaskDef {
  const where = `task ${index + 1}`;
  const unknown = Object.keys(raw).filter((k) => !TASK_KEYS.includes(k));
  if (unknown.length > 0) {
    throw new SuiteError(`${where}: unknown key(s) ${unknown.join(', ')}`);
  }
  const id = taskId(raw, where);
  const workflow = taskWorkflow(raw, where, id);
  const stack = taskStack(raw, where, id);
  const criteria = taskCriteria(raw, where, id);
  const failed = taskFailedAttempts(raw, where, id);
  return {
    id,
    workflow: workflow as BenchWorkflow,
    stack: stack as BenchStack,
    title: str(raw['title'], `${where} (${id}) title`),
    ticket: str(raw['ticket'], `${where} (${id}) ticket`),
    acceptanceCriteria: criteria.map((c) => String(c)),
    expected: str(raw['expected'], `${where} (${id}) expected`),
    ...(failed !== undefined ? { failedAttempts: (failed as string[]).map(String) } : {}),
    ...(raw['neverSolves'] === true ? { neverSolves: true } : {}),
    ...(raw['holdout'] === true ? { holdout: true } : {}),
  };
}

function taskId(raw: RawTask, where: string): string {
  const id = str(raw['id'], `${where} id`);
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(id)) {
    throw new SuiteError(`${where}: id must be lowercase kebab-case (got '${id}')`);
  }
  return id;
}

function taskWorkflow(raw: RawTask, where: string, id: string): string {
  const workflow = str(raw['workflow'], `${where} (${id}) workflow`);
  if (!WORKFLOW_SET.has(workflow)) {
    throw new SuiteError(
      `${where} (${id}): workflow must be one of ${[...WORKFLOW_SET].join(', ')} (got '${workflow}')`,
    );
  }
  return workflow;
}

function taskStack(raw: RawTask, where: string, id: string): string {
  const stack = str(raw['stack'], `${where} (${id}) stack`);
  if (!STACK_SET.has(stack)) {
    throw new SuiteError(
      `${where} (${id}): stack must be one of ${STACKS_WITH_TEMPLATES.join(', ')} (got '${stack}')`,
    );
  }
  return stack;
}

function taskCriteria(raw: RawTask, where: string, id: string): unknown[] {
  const criteria = raw['acceptanceCriteria'];
  if (!Array.isArray(criteria) || criteria.length === 0) {
    throw new SuiteError(`${where} (${id}): acceptanceCriteria must be a non-empty list`);
  }
  for (const c of criteria) {
    if (typeof c !== 'string' || c.trim().length < 5) {
      throw new SuiteError(`${where} (${id}): acceptance criteria must be strings of >= 5 chars`);
    }
  }
  return criteria;
}

function taskFailedAttempts(raw: RawTask, where: string, id: string): unknown {
  const failed = raw['failedAttempts'];
  if (
    failed !== undefined &&
    (!Array.isArray(failed) || failed.some((f) => typeof f !== 'string'))
  ) {
    throw new SuiteError(`${where} (${id}): failedAttempts must be a list of strings`);
  }
  return failed;
}
