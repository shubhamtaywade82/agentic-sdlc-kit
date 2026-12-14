// tooling/bench/lib/engine/observer.ts
//
// One observer-shaped JSONL line per task outcome (run-observer audit surface: single
// telemetry shape, honest fields, no fake zeros).

import { randomUUID } from 'node:crypto';
import type { BenchRunReport, TaskResult } from './types.js';

export function observerEventLine(
  report: Pick<BenchRunReport, 'runId'>,
  result: TaskResult,
): string {
  return JSON.stringify({
    schemaVersion: 1,
    id: randomUUID(),
    runId: report.runId,
    at: new Date().toISOString(),
    kind: 'verification',
    summary: `bench ${result.id}: ${result.status} (${result.summary})`,
    partial: result.tokensIn === null,
  });
}
