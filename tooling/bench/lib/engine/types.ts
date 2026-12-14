// tooling/bench/lib/engine/types.ts
//
// Public result and option types of the bench engine.

import type { BenchSuite as Suite } from '../suite.js';

export const BENCH_REPORT_SCHEMA_VERSION = 1 as const;

/** Per-task outcome. `error` is infra — never mixed into success rates. */
export type TaskStatus = 'passed' | 'failed' | 'error';

export interface TaskResult {
  readonly id: string;
  readonly workflow: string;
  readonly stack: string;
  readonly holdout: boolean;
  readonly status: TaskStatus;
  /** Human-readable derivation (bounded). */
  readonly summary: string;
  readonly turns: number;
  readonly phaseRetries: number;
  readonly verifyDurationMs: number;
  readonly wallClockMs: number;
  readonly evidenceChainComplete: boolean;
  readonly journalVerified: boolean;
  /** Token usage: null for the scripted driver (never a fake zero). */
  readonly tokensIn: number | null;
  readonly tokensOut: number | null;
}

export interface AggregateMetrics {
  readonly taskCount: number;
  readonly passed: number;
  readonly failed: number;
  readonly errored: number;
  /** passed / (passed + failed) — errors excluded, honestly. */
  readonly successRate: number;
  readonly evidenceChainCompletionRate: number;
  readonly meanWallClockMs: number;
  readonly medianWallClockMs: number;
  readonly meanVerifyDurationMs: number;
  readonly totalPhaseRetries: number;
  readonly byWorkflow: Readonly<Record<string, { total: number; passed: number }>>;
  readonly byStack: Readonly<Record<string, { total: number; passed: number }>>;
}

export interface BenchRunReport {
  readonly schemaVersion: typeof BENCH_REPORT_SCHEMA_VERSION;
  readonly runId: string;
  readonly suite: string;
  readonly suiteVersion: number;
  readonly driver: string;
  readonly modelConfig: Suite['modelConfig'];
  readonly startedAt: string;
  readonly durationMs: number;
  readonly tasks: readonly TaskResult[];
  readonly aggregate: AggregateMetrics;
}

export interface RunOptions {
  /** Repo root (templates + suites live under tooling/bench). */
  readonly root: string;
  /** Filter to specific task ids (used by tests and --task). */
  readonly onlyTaskIds?: ReadonlySet<string>;
  /** Override the protocol turn cap (tests use small values). */
  readonly maxTurns?: number;
  /** Keep workspaces for debugging (default: cleaned). */
  readonly keepWorkspaces?: boolean;
  /** Progress callback per completed task. */
  readonly onTask?: (result: TaskResult) => void;
}
