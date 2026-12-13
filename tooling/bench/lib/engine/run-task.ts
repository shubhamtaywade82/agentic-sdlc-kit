// tooling/bench/lib/engine/run-task.ts
//
// Drives ONE bench task and returns its scored result. A harness fault (fixture generation,
// protocol crash, workspace IO) becomes `error` with a harness message, never `failed`.

import type { BenchSuite as Suite, BenchTaskDef as TaskDef } from '../suite.js';
import { BenchTaskRun, type AuditOutcome } from './task-run.js';
import type { RunOptions, TaskResult } from './types.js';

export async function runBenchTask(
  task: TaskDef,
  suite: Suite,
  opts: RunOptions,
): Promise<TaskResult> {
  const run = new BenchTaskRun(task, suite, opts);
  try {
    const workspace = await run.prepare();
    await run.drive(workspace);
    const audit = await run.audit(workspace);
    return scoredResult(task, run, audit);
  } catch (err) {
    return errorResult(task, run, err);
  } finally {
    await run.cleanup();
  }
}

function scoredResult(task: TaskDef, run: BenchTaskRun, audit: AuditOutcome): TaskResult {
  return {
    id: task.id,
    workflow: task.workflow,
    stack: task.stack,
    holdout: task.holdout === true,
    status: run.status,
    summary: run.summary,
    turns: run.turns,
    phaseRetries: run.phaseRetries,
    verifyDurationMs: run.verifyDurationMs,
    wallClockMs: Date.now() - run.started,
    evidenceChainComplete: audit.evidenceChainComplete,
    journalVerified: audit.journalVerified,
    tokensIn: null, // scripted driver: no model tokens, honestly absent
    tokensOut: null,
  };
}

function errorResult(task: TaskDef, run: BenchTaskRun, err: unknown): TaskResult {
  return {
    id: task.id,
    workflow: task.workflow,
    stack: task.stack,
    holdout: task.holdout === true,
    status: 'error',
    summary: `harness error (never a task failure): ${err instanceof Error ? err.message : String(err)}`,
    turns: run.turns,
    phaseRetries: run.phaseRetries,
    verifyDurationMs: run.verifyDurationMs,
    wallClockMs: Date.now() - run.started,
    evidenceChainComplete: false,
    journalVerified: false,
    tokensIn: null,
    tokensOut: null,
  };
}
