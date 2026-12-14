// tooling/bench/lib/engine/aggregate.ts
//
// Suite-level metrics. Errors are excluded from every rate: an infra fault is never a
// task failure and never a success.

import type { AggregateMetrics, TaskResult } from './types.js';

type Tally = Record<string, { total: number; passed: number }>;

export function aggregate(results: readonly TaskResult[]): AggregateMetrics {
  const evaluated = results.filter((r) => r.status !== 'error');
  const passed = results.filter((r) => r.status === 'passed');
  const failed = results.filter((r) => r.status === 'failed');
  const errored = results.filter((r) => r.status === 'error');
  const chain = results.filter((r) => r.evidenceChainComplete);
  const wall = evaluated.map((r) => r.wallClockMs);
  const { byWorkflow, byStack } = tallyGroups(results);
  return {
    taskCount: results.length,
    passed: passed.length,
    failed: failed.length,
    errored: errored.length,
    successRate: evaluated.length === 0 ? 0 : passed.length / evaluated.length,
    evidenceChainCompletionRate: results.length === 0 ? 0 : chain.length / results.length,
    meanWallClockMs: mean(wall),
    medianWallClockMs: median(wall),
    meanVerifyDurationMs: mean(evaluated.map((r) => r.verifyDurationMs)),
    totalPhaseRetries: results.reduce((a, r) => a + r.phaseRetries, 0),
    byWorkflow,
    byStack,
  };
}

function tallyGroups(results: readonly TaskResult[]): { byWorkflow: Tally; byStack: Tally } {
  const byWorkflow: Tally = {};
  const byStack: Tally = {};
  for (const r of results) {
    if (r.status === 'error') continue; // errors never count in rates
    tally(byWorkflow, r.workflow, r);
    tally(byStack, r.stack, r);
  }
  return { byWorkflow, byStack };
}

function tally(groups: Tally, key: string, r: TaskResult): void {
  groups[key] ??= { total: 0, passed: 0 };
  groups[key]!.total++;
  if (r.status === 'passed') groups[key]!.passed++;
}

function mean(xs: readonly number[]): number {
  return xs.length === 0 ? 0 : Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const lo = sorted[mid - 1] ?? sorted[mid]!;
  const hi = sorted[mid]!;
  return sorted.length % 2 === 0 ? Math.round((lo + hi) / 2) : hi;
}
