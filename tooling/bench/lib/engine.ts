// tooling/bench/lib/engine.ts
//
// The self-hosted regression benchmark engine (ADR-0023): measures the
// harness itself — prompts, workflows, docs, and engine changes — by
// driving the REAL host protocol (the same core functions behind
// `kit next` / `kit feature <phase>`) end-to-end per task, headlessly,
// deterministically (scripted driver), with no human in the loop.
//
// Scoring is deliberately boring: a task passes only if
//   1. every task in the run state completed a full Red -> Green ->
//      Refactor evidence chain,
//   2. `finalizeFeatureRun` (whole-profile verification) passed, and
//   3. the hash-chained journal verifies.
// Anything else the harness itself did wrong is an `error`, NEVER a
// task `failed` — bench infra bugs must not masquerade as regressions.
//
// Architecture: this lives in tooling/bench (not packages/core) on
// purpose — the engine under measurement must not depend on the
// measuring harness (ADR-0023; check-architecture does not scan
// tooling/, and the engine imports core straight from source so a bench
// run always measures the current tree, not a stale build).
//
// This file is the public barrel. Implementation lives in ./engine/.

export { BENCH_REPORT_SCHEMA_VERSION } from './engine/types.js';
export type {
  AggregateMetrics,
  BenchRunReport,
  RunOptions,
  TaskResult,
  TaskStatus,
} from './engine/types.js';
export { materializeWorkspace } from './engine/fixture.js';
export { runBenchTask } from './engine/run-task.js';
export { runSuite } from './engine/run-suite.js';
export { observerEventLine } from './engine/observer.js';
