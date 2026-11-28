// packages/core/src/bench/suite.ts
//
// Loads a benchmark suite from disk: suite.yml and tasks/*.yml. Fail closed: a task that does not
// validate, a duplicate id, or a missing suite is an error, never a smaller suite.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import {
  BenchSuiteSchema,
  BenchTaskSchema,
  Errors,
  err,
  ok,
  type BenchSuite,
  type BenchTask,
  type Result,
} from '@agentic-sdlc-kit/contracts';

export interface LoadedSuite {
  readonly dir: string;
  readonly suite: BenchSuite;
  readonly tasks: readonly BenchTask[];
}

async function readYaml(file: string): Promise<Result<unknown>> {
  try {
    return ok(parseYaml(await fs.readFile(file, 'utf8')));
  } catch (cause) {
    return err(Errors.contractInvalid(`${path.basename(file)}: cannot read or parse YAML`, { file }, cause));
  }
}

export async function loadSuite(dir: string): Promise<Result<LoadedSuite>> {
  const suiteRaw = await readYaml(path.join(dir, 'suite.yml'));
  if (!suiteRaw.ok) return suiteRaw;
  const suite = BenchSuiteSchema.safeParse(suiteRaw.value);
  if (!suite.success) return err(Errors.contractInvalid('suite.yml failed validation', { issues: suite.error.issues.map((i) => i.path.join('.')) }));

  let names: string[];
  try {
    names = (await fs.readdir(path.join(dir, 'tasks'))).filter((n) => /\.ya?ml$/.test(n)).sort();
  } catch (cause) {
    return err(Errors.contractInvalid('the suite has no tasks/ directory', { dir }, cause));
  }
  if (names.length === 0) return err(Errors.contractInvalid('the suite has no task files', { dir }));

  const tasks: BenchTask[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const raw = await readYaml(path.join(dir, 'tasks', name));
    if (!raw.ok) return raw;
    const task = BenchTaskSchema.safeParse(raw.value);
    if (!task.success) return err(Errors.contractInvalid(`${name} failed validation`, { file: name }));
    if (seen.has(task.data.id)) return err(Errors.contractInvalid(`duplicate task id ${task.data.id}`, { file: name }));
    seen.add(task.data.id);
    tasks.push(task.data);
  }
  return ok({ dir, suite: suite.data, tasks });
}
