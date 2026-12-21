// packages/core/src/verification/process-runner/runner.ts
// ProcessVerificationRunner: the shell-free runner behind task-targeted Red evidence (ADR-0018 P1)
// and the whole-profile verification report.

import {
  Errors,
  rollupReportStatus,
  type Check,
  type ProjectProfile,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import {
  containerCommand,
  planExecution,
  type ExecutionPlan,
} from '../isolated-execution.js';
import type { VerificationRunner } from '../runner.js';
import { executeProcess } from './execute.js';
import { isolationEvidence, nextContainerSequence } from './isolation.js';
import { DEFAULT_MAX_OUTPUT_BYTES, clampTimeout, resolveCommandTimeoutMs } from './limits.js';
import { toProcessResult } from './outcome.js';
import type { CommandExecutor, CommandOutcome, ProcessResult, ProcessRunOptions } from './types.js';

/** Categories the report path runs, in order. */
const CATEGORIES: ReadonlyArray<keyof ProjectProfile['commands']> = [
  'test',
  'lint',
  'typecheck',
  'build',
];

/** Resolved bounds for one command execution. */
interface ExecBounds {
  readonly cwd: string;
  readonly timeoutMs: number;
  readonly maxOutputBytes: number;
}

/** An isolation plan that may run. The refused case returns before any execution. */
type OkPlan = Extract<ExecutionPlan, { ok: true }>;

/** Per-run state of the report path. */
interface RunContext {
  readonly bounds: ExecBounds;
  readonly plan: OkPlan;
  readonly isoNote: string[];
  readonly stamp: number;
  readonly dryRun: boolean;
}

function boundsOf(opts: ProcessRunOptions): ExecBounds {
  return {
    cwd: opts.cwd ?? process.cwd(),
    timeoutMs: opts.timeoutMs ?? resolveCommandTimeoutMs(),
    maxOutputBytes: opts.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
  };
}

/**
 * How much of a command's output the report keeps. A failed step keeps enough to name the failing test (#403);
 * a passing step keeps the short tail it always had.
 */
function tailChars(status: string): number {
  return status === 'passed' ? 2000 : 16000;
}

export class ProcessVerificationRunner implements VerificationRunner {
  private readonly exec: CommandExecutor;

  constructor(exec: CommandExecutor = executeProcess) {
    this.exec = exec;
  }

  /**
   * Execute ONE task-targeted verification command (argv array, shell: false,
   * scoped cwd, bounded timeout and output) and return a structured,
   * classified result. Used by the TDD phase gate (ADR-0018 P1) so that
   * Red evidence is bound to the task's own verification, not the whole
   * project profile. NEVER throws; failures are carried in the result.
   *
   * With `opts.isolation`, the command routes through the container driver
   * (issue #49): a refused plan fails closed — no host execution.
   */
  async runCommand(
    cmd: readonly string[],
    opts: ProcessRunOptions = {},
  ): Promise<Result<ProcessResult>> {
    // Phase evidence requires REAL execution: a dry run cannot produce
    // Red/Green evidence (ADR-0018). Fail closed rather than pretend.
    if (opts.dryRun) {
      return {
        ok: false,
        error: Errors.verificationFailed(
          'task-targeted verification cannot be a dry run: phase evidence requires real execution',
        ),
      };
    }
    const bounds = boundsOf(opts);
    const plan = planExecution(opts.isolation);
    if (!plan.ok) {
      return { ok: false, error: Errors.verificationFailed(plan.reason) };
    }
    const outcome = await this.executeRouted(cmd, plan, bounds);
    const value = toProcessResult(outcome);
    // Issue #49 review follow-up: task-targeted Red evidence says WHERE it
    // ran, with the same evidence line the report path records.
    const [isolation] = isolationEvidence(plan);
    return { ok: true, value: isolation !== undefined ? { ...value, isolation } : value };
  }

  async run(
    profile: ProjectProfile,
    opts: ProcessRunOptions = {},
  ): Promise<Result<VerificationReport>> {
    const plan = planExecution(opts.isolation);
    if (!plan.ok) {
      // Fail closed before ANY command executes (issue #49): a refused
      // isolation plan must not degrade into a host run.
      return { ok: false, error: Errors.verificationFailed(plan.reason) };
    }
    const ctx: RunContext = {
      bounds: boundsOf(opts),
      plan,
      isoNote: isolationEvidence(plan),
      stamp: Date.now(),
      dryRun: !!opts.dryRun,
    };
    const checks: Check[] = [];
    for (const cat of CATEGORIES) {
      for (const cmd of profile.commands[cat] ?? []) {
        checks.push(await this.runOne(cat, cmd, ctx));
      }
    }
    const report: VerificationReport = {
      schemaVersion: 1,
      runId: `run-${Date.now()}`,
      status: rollupReportStatus(checks),
      checks,
      ...(opts.commitSha ? { commitSha: opts.commitSha } : {}),
    };
    return { ok: true, value: report };
  }

  /** One report-path check: skipped under a dry run, otherwise executed and recorded with evidence. */
  private async runOne(
    cat: keyof ProjectProfile['commands'],
    cmd: string[],
    ctx: RunContext,
  ): Promise<Check> {
    if (ctx.dryRun) return { id: cat, status: 'skipped', required: true, command: cmd };
    const outcome = await this.execForRun(cmd, ctx);
    return {
      id: cat,
      status: outcome.status,
      required: true,
      command: cmd,
      durationMs: outcome.durationMs,
      evidence: [...ctx.isoNote, ...(outcome.output ? [outcome.output.slice(-tailChars(outcome.status))] : [])],
    };
  }

  /** One report-path command, routed per the plan. The container path names it from the run stamp. */
  private execForRun(cmd: readonly string[], ctx: RunContext): Promise<CommandOutcome> {
    const { plan, bounds } = ctx;
    if (plan.kind !== 'container') {
      return this.exec(cmd, bounds.cwd, bounds.timeoutMs, bounds.maxOutputBytes);
    }
    const { argv } = containerCommand(
      plan.isolation,
      plan.workspace,
      cmd,
      nextContainerSequence(),
      ctx.stamp,
    );
    return this.exec(
      argv,
      bounds.cwd,
      clampTimeout(bounds.timeoutMs, plan.isolation.timeoutSeconds * 1_000),
      bounds.maxOutputBytes,
    );
  }

  /** One task-targeted command: host argv as-is, or the container argv named from the wall clock. */
  private executeRouted(
    cmd: readonly string[],
    plan: OkPlan,
    bounds: ExecBounds,
  ): Promise<CommandOutcome> {
    if (plan.kind !== 'container') {
      return this.exec(cmd, bounds.cwd, bounds.timeoutMs, bounds.maxOutputBytes);
    }
    const { argv, profileTimeoutMs } = containerCommand(
      plan.isolation,
      plan.workspace,
      cmd,
      nextContainerSequence(),
      Date.now(),
    );
    return this.exec(
      argv,
      bounds.cwd,
      clampTimeout(bounds.timeoutMs, profileTimeoutMs),
      bounds.maxOutputBytes,
    );
  }
}
