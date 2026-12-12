// packages/cli/src/application/bench/harness.ts
//
// Runs one benchmark suite (roadmap Phase 5). For each task: a disposable git worktree at the pinned
// commit, the suite's optional setup, the suite's runner under the task budget, the task's overlay
// (the fix's own tests, written after the agent has finished), then the task's acceptance commands in
// order. The worktree is removed afterwards, whatever happened. Commands are argv arrays, never a shell.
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
import type {
  BenchReport,
  BenchRun,
  BenchSuite,
  BenchTask,
  MeasuredRoutingObservation,
} from '@agentic-sdlc-kit/contracts';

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

type Verdict = { readonly outcome: BenchRun['outcome']; readonly reason: string };

/** Where one task runs: its worktree, its clock, and the suite's runner and setup under the task budget. */
interface TaskSetting {
  readonly repo: string;
  readonly worktree: string;
  readonly started: number;
  readonly runnerArgv: readonly string[];
  readonly setup: BenchSuite['runner']['setup'];
  readonly budgetMs: number;
}

const NO_OUTPUT: RunnerStdout = { text: '', truncated: false };
const NOT_RUN: RunFacts['acceptance'] = { spawnError: false, allPassed: false, failedCheck: null };
const NOT_STARTED: RunFacts['runner'] = { spawnError: false, timedOut: false, exitCode: null };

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

/** Why a setup command failed, or null when it succeeded. A failed setup is an environment, not a model. */
async function runSetup(setup: NonNullable<BenchSuite['runner']['setup']>, worktree: string): Promise<string | null> {
  const [file = '', ...args] = setup.argv;
  const run = await runToSettlement(file, args, worktree, setup.timeoutMs, MAX_OUTPUT);
  if (run.spawnError !== undefined) return 'the setup command is not installed';
  if (run.timedOut) return 'the setup command timed out';
  if (run.exitCode !== 0) return `the setup command exited ${run.exitCode}`;
  return null;
}

/** Writes each overlay file, from its own commit, into the worktree. Returns why one could not be read. */
async function applyOverlay(repo: string, overlay: BenchTask['overlay'], worktree: string): Promise<string | null> {
  for (const item of overlay) {
    const shown = await runToSettlement('git', ['show', `${item.commit}:${item.path}`], repo, GIT_TIMEOUT_MS, MAX_OUTPUT);
    if (shown.spawnError !== undefined || shown.timedOut || shown.exitCode !== 0 || shown.truncated) {
      return `the overlay ${item.path} could not be read at ${item.commit.slice(0, 12)}`;
    }
    const target = path.join(worktree, item.path);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, shown.stdout, 'utf8');
  }
  return null;
}

/** Worktree and setup. A failure here is an environment, so the runner never starts. */
async function prepare(task: BenchTask, setting: TaskSetting): Promise<Verdict | null> {
  const { repo, worktree, setup } = setting;
  if (!(await runGit(repo, ['worktree', 'add', '--detach', worktree, task.commit]))) {
    return classifyRun({ worktreeOk: false, runner: NOT_STARTED, acceptance: NOT_RUN });
  }
  const failure = setup === undefined ? null : await runSetup(setup, worktree);
  return failure === null ? null : { outcome: 'infra_error', reason: failure };
}

/** The runner, then the overlay, then acceptance. The overlay is written only after the agent has finished. */
async function runAgent(task: BenchTask, setting: TaskSetting): Promise<RunResult> {
  const { repo, worktree, started, budgetMs } = setting;
  const [file = '', ...args] = setting.runnerArgv;
  // BENCH (issue #46): the task's ticket is the agent's input. Delivered as
  // environment, not argv — a ticket is prose (up to 4000 chars per the task
  // schema), and argv would leak it into every `ps` on the box. The runner
  // may also want to know the worktree it owns (KIT_BENCH_WORKTREE), though
  // it is the cwd already.
  const runnerEnv = {
    KIT_BENCH_TICKET: task.ticket,
    KIT_BENCH_TASK_ID: task.id,
    KIT_BENCH_WORKTREE: worktree,
  };
  const runner = await runToSettlement(file, args, worktree, budgetMs, MAX_OUTPUT, runnerEnv);
  const runnerFacts = { spawnError: runner.spawnError !== undefined, timedOut: runner.timedOut, exitCode: runner.exitCode };
  const stdout = { text: runner.stdout, truncated: runner.truncated };
  const runnerPassed = runner.spawnError === undefined && !runner.timedOut && runner.exitCode === 0;
  if (!runnerPassed) return finish(task, classifyRun({ worktreeOk: true, runner: runnerFacts, acceptance: NOT_RUN }), started, stdout);
  const overlayFailure = await applyOverlay(repo, task.overlay, worktree);
  if (overlayFailure !== null) return finish(task, { outcome: 'infra_error', reason: overlayFailure }, started, NO_OUTPUT);
  const acceptance = await runAcceptance(task, worktree, budgetMs);
  return finish(task, classifyRun({ worktreeOk: true, runner: runnerFacts, acceptance }), started, stdout);
}

async function runTask(task: BenchTask, setting: TaskSetting): Promise<RunResult> {
  const failed = await prepare(task, setting);
  if (failed !== null) return finish(task, failed, setting.started, NO_OUTPUT);
  return runAgent(task, setting);
}

async function runOne(loaded: LoadedSuite, task: BenchTask): Promise<RunResult> {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-bench-'));
  const setting: TaskSetting = {
    repo: path.resolve(loaded.dir, task.repository),
    worktree: path.join(scratch, 'wt'),
    started: Date.now(),
    runnerArgv: loaded.suite.runner.argv,
    setup: loaded.suite.runner.setup,
    budgetMs: Math.min(task.budget.timeoutMs, loaded.suite.runner.timeoutMs),
  };
  try {
    return await runTask(task, setting);
  } finally {
    await runGit(setting.repo, ['worktree', 'remove', '--force', setting.worktree]);
    await runGit(setting.repo, ['worktree', 'prune']);
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

function finish(
  task: BenchTask,
  verdict: Verdict,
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
