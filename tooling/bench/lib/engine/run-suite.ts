// tooling/bench/lib/engine/run-suite.ts
//
// Runs a whole suite (optionally filtered) sequentially and produces the report.

import { randomUUID } from 'node:crypto';
import type { BenchSuite as Suite } from '../suite.js';
import { aggregate } from './aggregate.js';
import { runBenchTask } from './run-task.js';
import {
  BENCH_REPORT_SCHEMA_VERSION,
  type BenchRunReport,
  type RunOptions,
  type TaskResult,
} from './types.js';

export async function runSuite(suite: Suite, opts: RunOptions): Promise<BenchRunReport> {
  const startedAt = new Date().toISOString();
  const startMs = Date.now();
  const tasks = suite.tasks.filter(
    (t) => opts.onlyTaskIds === undefined || opts.onlyTaskIds.has(t.id),
  );
  const results: TaskResult[] = [];
  for (const task of tasks) {
    const result = await runBenchTask(task, suite, opts);
    results.push(result);
    opts.onTask?.(result);
  }
  return {
    schemaVersion: BENCH_REPORT_SCHEMA_VERSION,
    runId: `bench-${startedAt.replace(/[^0-9]/g, '').slice(0, 14)}-${randomUUID().slice(0, 8)}`,
    suite: suite.suite,
    suiteVersion: suite.version,
    driver: suite.driver,
    modelConfig: suite.modelConfig,
    startedAt,
    durationMs: Date.now() - startMs,
    tasks: results,
    aggregate: aggregate(results),
  };
}
