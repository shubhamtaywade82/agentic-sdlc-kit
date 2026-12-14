// tooling/bench/lib/suite/parse.ts
// Validation of a parsed suite document. Checks run in the schema's fixed order: unknown keys,
// modelConfig, defaults, driver, tasks (with duplicate ids), then `suite`, which the return
// literal reads last.

import { str } from './check.js';
import { parseTask, type RawTask } from './task.js';
import { SuiteError, type BenchSuite, type BenchTaskDef, type ModelConfig } from './types.js';

const SUITE_KEYS = ['suite', 'version', 'description', 'driver', 'modelConfig', 'defaults', 'tasks'];

/** Parse a suite document (already-loaded YAML object). Validated strictly. */
export function parseSuite(doc: unknown, source: string): BenchSuite {
  if (typeof doc !== 'object' || doc === null) {
    throw new SuiteError(`${source}: suite must be a YAML mapping`);
  }
  const raw = doc as Record<string, unknown>;
  const unknown = Object.keys(raw).filter((k) => !SUITE_KEYS.includes(k));
  if (unknown.length > 0) {
    throw new SuiteError(`${source}: unknown key(s) ${unknown.join(', ')}`);
  }
  const modelConfig = modelConfigOf(raw, source);
  const maxPhaseAttempts = maxPhaseAttemptsOf(raw, source);
  const driver = driverOf(raw, source);
  const tasks = tasksOf(raw, source);
  return {
    suite: str(raw['suite'], `${source} suite`),
    version: Number(raw['version'] ?? 1),
    description: typeof raw['description'] === 'string' ? raw['description'] : '',
    driver,
    modelConfig,
    defaults: { maxPhaseAttempts },
    tasks,
  };
}

function modelConfigOf(raw: Record<string, unknown>, source: string): ModelConfig {
  const modelRaw = (raw['modelConfig'] ?? {}) as Record<string, unknown>;
  const modelConfig: ModelConfig = {
    provider: str(modelRaw['provider'], `${source} modelConfig.provider`),
    model: str(modelRaw['model'], `${source} modelConfig.model`),
    temperature: Number(modelRaw['temperature'] ?? 0),
    maxTurns: Number(modelRaw['maxTurns'] ?? 24),
    tokenBudget: Number(modelRaw['tokenBudget'] ?? 200_000),
  };
  if (!Number.isFinite(modelConfig.temperature) || modelConfig.temperature < 0) {
    throw new SuiteError(`${source}: modelConfig.temperature must be >= 0`);
  }
  return modelConfig;
}

function maxPhaseAttemptsOf(raw: Record<string, unknown>, source: string): number {
  const defaultsRaw = (raw['defaults'] ?? {}) as Record<string, unknown>;
  const maxPhaseAttempts = Number(defaultsRaw['maxPhaseAttempts'] ?? 3);
  if (!Number.isInteger(maxPhaseAttempts) || maxPhaseAttempts < 1) {
    throw new SuiteError(`${source}: defaults.maxPhaseAttempts must be an integer >= 1`);
  }
  return maxPhaseAttempts;
}

function driverOf(raw: Record<string, unknown>, source: string): string {
  const driver = str(raw['driver'], `${source} driver`);
  if (driver !== 'scripted' && !driver.startsWith('provider:')) {
    throw new SuiteError(`${source}: driver must be 'scripted' or 'provider:<id>' (got '${driver}')`);
  }
  return driver;
}

function tasksOf(raw: Record<string, unknown>, source: string): BenchTaskDef[] {
  const tasksRaw = raw['tasks'];
  if (!Array.isArray(tasksRaw) || tasksRaw.length === 0) {
    throw new SuiteError(`${source}: tasks must be a non-empty list`);
  }
  const tasks = tasksRaw.map((t, i) => parseTask(t as RawTask, i));
  const seen = new Set<string>();
  for (const t of tasks) {
    if (seen.has(t.id)) throw new SuiteError(`${source}: duplicate task id '${t.id}'`);
    seen.add(t.id);
  }
  return tasks;
}
