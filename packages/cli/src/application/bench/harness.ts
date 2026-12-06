// packages/cli/src/application/bench/harness.ts
//
// Runs one benchmark suite (roadmap Phase 5). For each task: a disposable git worktree at the pinned
// commit, the suite's runner under the task budget, then the task's acceptance commands in order.
// The worktree is removed afterwards, whatever happened. Commands are argv arrays, never a shell.
//
// Trust: the runner and the acceptance commands execute code from the repository under test, the
// same trust `kit verify` extends to a project's own commands. The worktree isolates the working
// tree, not the process: this runner does not provide a sandbox, and the docs say so.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  classifyRun,
  observationFromRun,
  runToSettlement,
  summarise,
  type LoadedSuite,
  type RunFacts,
} from '@agentic-sdlc-kit/core';
import type { BenchReport, BenchRun, BenchTask, MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';

/** What a run leaves behind: its bench record, and the routing observation it yields, if any (issue #48). */
export interface RunResult {
  readonly run: BenchRun;
  readonly observation: MeasuredRoutingObservation | null;
}

export interface SuiteResult {
  readonly report: BenchReport;
  readonly observations: readonly MeasuredRoutingObservation[];
}

interface RunnerStdout {
  readonly text: string;
  readonly truncated: boolean;
}

const NO_OUTPUT: RunnerStdout = { text: '', truncated: false };

const GIT_TIMEOUT_MS = 120_000;
const MAX_OUTPUT = 4 * 1024 * 1024;

async function runGit(repo: string, args: readonly string[]): Promise<boolean> {
  const run = await runToSettlement('git', args, repo, GIT_TIMEOUT_MS, MAX_OUTPUT);
  return run.spawnError === undefined && !run.timedOut && run.exitCode === 0;
}

async function runAcceptance(
  task: BenchTask,
  worktree: string,
  timeoutMs: number,
): Promise<RunFacts['acceptance']> {
  for (const argv of task.acceptance) {
    const [file = '', ...args] = argv;
    const run = await runToSettlement(file, args, worktree, timeoutMs, MAX_OUTPUT);
    if (run.spawnError !== undefined) return { spawnError: true, allPassed: false, failedCheck: argv.join(' ') };
    if (run.timedOut || run.exitCode !== 0) return { spawnError: false, allPassed: false, failedCheck: argv.join(' ') };
  }
  return { spawnError: false, allPassed: true, failedCheck: null };
}

async function runOne(loaded: LoadedSuite, task: BenchTask): Promise<RunResult> {
  const started = Date.now();
  const repo = path.resolve(loaded.dir, task.repository);
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-bench-'));
  const worktree = path.join(scratch, 'wt');
  try {
    const worktreeOk = await runGit(repo, ['worktree', 'add', '--detach', worktree, task.commit]);
    if (!worktreeOk) {
      const facts: RunFacts = {
        worktreeOk: false,
        runner: { spawnError: false, timedOut: false, exitCode: null },
        acceptance: { spawnError: false, allPassed: false, failedCheck: null },
      };
      return finish(task, classifyRun(facts), started, NO_OUTPUT);
    }
    const budget = Math.min(task.budget.timeoutMs, loaded.suite.runner.timeoutMs);
    const [file = '', ...args] = loaded.suite.runner.argv;
    const runner = await runToSettlement(file, args, worktree, budget, MAX_OUTPUT);
    const acceptance = runner.spawnError !== undefined || runner.timedOut || runner.exitCode !== 0
      ? { spawnError: false, allPassed: false, failedCheck: null }
      : await runAcceptance(task, worktree, budget);
    const facts: RunFacts = {
      worktreeOk: true,
      runner: { spawnError: runner.spawnError !== undefined, timedOut: runner.timedOut, exitCode: runner.exitCode },
      acceptance,
    };
    return finish(task, classifyRun(facts), started, { text: runner.stdout, truncated: runner.truncated });
  } finally {
    await runGit(repo, ['worktree', 'remove', '--force', worktree]);
    await runGit(repo, ['worktree', 'prune']);
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

function finish(
  task: BenchTask,
  verdict: { outcome: BenchRun['outcome']; reason: string },
  started: number,
  stdout: RunnerStdout,
): RunResult {
  const durationMs = Date.now() - started;
  const run: BenchRun = { task: task.id, split: task.split, outcome: verdict.outcome, durationMs, reason: verdict.reason };
  const observation = observationFromRun({
    runId: `${task.id}-${started}`,
    occurredAt: new Date(started).toISOString(),
    outcome: verdict.outcome,
    durationMs,
    stdout: stdout.text,
    truncated: stdout.truncated,
  });
  return { run, observation };
}

/** Runs every task of a suite, in order. A task's failure never stops the others. */
export async function runSuite(loaded: LoadedSuite, now: Date): Promise<SuiteResult> {
  const results: RunResult[] = [];
  for (const task of loaded.tasks) results.push(await runOne(loaded, task));
  const runs = results.map((r) => r.run);
  const report: BenchReport = {
    schemaVersion: 1,
    suite: { name: loaded.suite.name, version: loaded.suite.version },
    generatedAt: now.toISOString(),
    runs,
    tune: summarise(runs.filter((r) => r.split === 'tune')),
    holdout: summarise(runs.filter((r) => r.split === 'holdout')),
  };
  const observations = results.flatMap((r) => (r.observation === null ? [] : [r.observation]));
  return { report, observations };
}
