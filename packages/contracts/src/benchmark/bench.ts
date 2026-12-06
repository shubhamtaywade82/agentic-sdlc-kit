// packages/contracts/src/benchmark/bench.ts
//
// The agent regression benchmark (platform roadmap Phase 5, issue #46). A suite pins a runner and a
// set of tasks; each task pins a repository commit, a ticket, deterministic acceptance commands and
// a budget. Results separate infrastructure failures from agent failures.

import { z } from 'zod';
import { isRepoRelativePath } from '../constitution/rule.js';

export const BENCH_SCHEMA_VERSION = 1 as const;

const KEBAB = /^[a-z][a-z0-9-]*$/;
const argv = z.array(z.string().min(1)).min(1);
const FULL_SHA = /^[0-9a-f]{40}$/;
const timeoutMs = z.number().int().min(1000).max(3_600_000);

export const BenchSuiteSchema = z
  .object({
    schemaVersion: z.literal(BENCH_SCHEMA_VERSION),
    name: z.string().regex(KEBAB),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    // The agent runner, run in each task's disposable worktree. Argv only: no shell.
    runner: z
      .object({
        argv,
        timeoutMs,
        // Optional, run once in each worktree before the runner (issue #46). A failure is an
        // infrastructure error: a broken environment is not a model result.
        setup: z.object({ argv, timeoutMs }).strict().optional(),
      })
      .strict(),
  })
  .strict();
export type BenchSuite = z.infer<typeof BenchSuiteSchema>;

export const BenchTaskSchema = z
  .object({
    schemaVersion: z.literal(BENCH_SCHEMA_VERSION),
    id: z.string().regex(KEBAB),
    title: z.string().min(1).max(200),
    // Tasks marked holdout are never used to tune prompts or skills. Reports keep them apart.
    split: z.enum(['tune', 'holdout']),
    // A git repository inside the suite directory: no traversal, so a suite is self-contained.
    repository: z.string().min(1).refine(isRepoRelativePath, 'repository must be a relative path, without traversal'),
    commit: z.string().regex(FULL_SHA, 'commit must be a full sha'),
    ticket: z.string().min(1).max(4000),
    // Deterministic checks, run in the worktree after the runner. Every one must exit 0.
    acceptance: z.array(argv).min(1),
    // Files from another commit, written into the worktree after the runner and before acceptance: the
    // fix's own tests, which the agent never sees (issue #46). The path is repo-relative, with no traversal.
    overlay: z
      .array(z.object({ commit: z.string().regex(FULL_SHA, 'overlay commit must be a full sha'), path: z.string().min(1).refine(isRepoRelativePath, 'overlay path must be repo-relative, without traversal') }).strict())
      .max(20)
      .default([]),
    budget: z.object({ timeoutMs: z.number().int().min(1000).max(3_600_000) }).strict(),
  })
  .strict();
export type BenchTask = z.infer<typeof BenchTaskSchema>;

export const BenchOutcomeSchema = z.enum(['success', 'agent_failed', 'infra_error']);
export type BenchOutcome = z.infer<typeof BenchOutcomeSchema>;

export const BenchRunSchema = z
  .object({
    task: z.string().min(1),
    split: z.enum(['tune', 'holdout']),
    outcome: BenchOutcomeSchema,
    durationMs: z.number().int().nonnegative(),
    reason: z.string().min(1),
  })
  .strict();
export type BenchRun = z.infer<typeof BenchRunSchema>;

export const BenchSummarySchema = z
  .object({
    runs: z.number().int().nonnegative(),
    successes: z.number().int().nonnegative(),
    agentFailures: z.number().int().nonnegative(),
    infraErrors: z.number().int().nonnegative(),
    // Infrastructure errors are excluded from the rate: a broken environment is not a model result.
    successRate: z.number().min(0).max(1).nullable(),
    // Wilson 95% interval over the scored runs; null when there are none.
    interval95: z.object({ low: z.number(), high: z.number() }).nullable(),
    medianDurationMs: z.number().nonnegative().nullable(),
  })
  .strict();
export type BenchSummary = z.infer<typeof BenchSummarySchema>;

export const BenchReportSchema = z
  .object({
    schemaVersion: z.literal(BENCH_SCHEMA_VERSION),
    suite: z.object({ name: z.string(), version: z.string() }).strict(),
    generatedAt: z.string().datetime(),
    runs: z.array(BenchRunSchema),
    tune: BenchSummarySchema,
    holdout: BenchSummarySchema,
  })
  .strict();
export type BenchReport = z.infer<typeof BenchReportSchema>;
