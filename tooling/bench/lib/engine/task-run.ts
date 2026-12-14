// tooling/bench/lib/engine/task-run.ts
//
// One bench task driven through the real protocol (the same core functions behind
// `kit next` / `kit feature <phase>`). Mutable run state lives on BenchTaskRun. The loop
// dispatches each requiredAction to a handler; a handler returns true when the run must
// stop, after recording its terminal status and summary.
//
// Every harness fault raises InfraError, which the caller turns into `error`, never
// `failed`. `failed` is reserved for the agent/protocol outcome.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  computeNextAction,
  finalizeFeatureRun,
  loadFeatureRunState,
  runTddPhase,
  startFeatureRun,
  verifyJournal,
} from '../../../../packages/core/src/index.js';
import type { BenchSuite as Suite, BenchTaskDef as TaskDef } from '../suite.js';
import { materializeWorkspace, runIdFor } from './fixture.js';
import type { RunOptions, TaskStatus } from './types.js';

type NextAction = Extract<Awaited<ReturnType<typeof computeNextAction>>, { ok: true }>['value'];

export interface AuditOutcome {
  readonly evidenceChainComplete: boolean;
  readonly journalVerified: boolean;
}

export class InfraError extends Error {}

/** The scripted agent's solution attempt sequence for the green phase: every failed attempt
 * first, then the real solution — unless the task pins a lying agent (neverSolves). */
function greenAttempts(task: TaskDef): string[] {
  const attempts = [...(task.failedAttempts ?? [])];
  if (task.neverSolves !== true) attempts.push(task.expected);
  if (attempts.length === 0) attempts.push(task.expected); // defensive: never empty
  return attempts;
}

async function writeSolution(workspace: string, content: string): Promise<void> {
  const file = path.join(workspace, '.bench', 'solution.txt');
  await fs.writeFile(file, `${content}\n`, 'utf8');
}

export class BenchTaskRun {
  readonly runId: string;
  readonly started = Date.now();
  workspace: string | undefined;
  turns = 0;
  phaseRetries = 0;
  greenAttemptIndex = 0;
  verifyDurationMs = 0;
  summary = '';
  status: TaskStatus = 'failed';
  private attempts: string[] = [];
  private maxTurns = 0;
  private maxPhaseAttempts = 0;

  constructor(
    readonly task: TaskDef,
    private readonly suite: Suite,
    private readonly opts: RunOptions,
  ) {
    this.runId = runIdFor(task.workflow);
  }

  /** Create the isolated workspace, materialize the fixture, and fix the run limits. */
  async prepare(): Promise<string> {
    const workspace = await fs.mkdtemp(path.join(os.tmpdir(), `bench-${this.task.id}-`));
    this.workspace = workspace;
    await materializeWorkspace(this.opts.root, this.task, workspace);
    this.attempts = greenAttempts(this.task);
    this.maxTurns = this.opts.maxTurns ?? this.suite.modelConfig.maxTurns;
    this.maxPhaseAttempts = this.suite.defaults.maxPhaseAttempts;
    return workspace;
  }

  /** One computeNextAction per turn until a handler stops the run or the turn cap is hit. */
  async drive(workspace: string): Promise<void> {
    for (let turn = 0; turn < this.maxTurns; turn++) {
      const nextRes = await computeNextAction({ projectRoot: workspace, featureId: this.runId });
      if (!nextRes.ok) {
        throw new InfraError(`kit next failed: ${nextRes.error.message}`);
      }
      this.turns++;
      if (await this.dispatch(workspace, nextRes.value)) break;
    }
    if (this.turns >= this.maxTurns && this.status !== 'passed' && this.summary === '') {
      this.status = 'failed';
      this.summary = `exceeded maxTurns (${this.maxTurns}) without completing`;
    }
  }

  /** Evidence chain + journal audit (scoring, not just the report): a pass without a complete
   * persisted chain or a verifying journal is a failed task, never a passed one. */
  async audit(workspace: string): Promise<AuditOutcome> {
    let evidenceChainComplete = false;
    const stateRes = await loadFeatureRunState(workspace, this.runId);
    if (stateRes.ok) {
      evidenceChainComplete = Object.values(stateRes.value.tasks).every(
        (t) => t.phase === 'completed',
      );
    }
    if (this.status === 'passed' && !evidenceChainComplete) {
      this.status = 'failed';
      this.summary = 'passed verification but the persisted chain is incomplete';
    }
    const journalRes = await verifyJournal(workspace, this.runId);
    const journalVerified = journalRes.ok;
    if (this.status === 'passed' && !journalVerified) {
      this.status = 'failed';
      this.summary = `passed verification but the journal audit failed: ${journalRes.error.message.slice(0, 120)}`;
    }
    return { evidenceChainComplete, journalVerified };
  }

  /** Remove the workspace unless the caller asked to keep it. */
  async cleanup(): Promise<void> {
    if (this.workspace === undefined || this.opts.keepWorkspaces === true) return;
    await fs.rm(this.workspace, { recursive: true, force: true }).catch(() => undefined);
  }

  /** Returns true when the loop must stop. */
  private async dispatch(workspace: string, next: NextAction): Promise<boolean> {
    switch (next.requiredAction) {
      case 'feature.start':
        await this.startFeature(workspace);
        return false;
      case 'task.red':
        await this.runRed(workspace, next.taskId!);
        return false;
      case 'task.green':
        return this.runGreen(workspace, next.taskId!);
      case 'task.refactor':
        return this.runRefactor(workspace, next.taskId!);
      case 'feature.verify':
        return this.verify(workspace);
      case 'run.completed':
        this.status = 'passed';
        this.summary = `run completed after ${this.turns} protocol steps`;
        return true;
      default:
        throw new InfraError(`unhandled protocol action '${next.requiredAction}'`);
    }
  }

  private async startFeature(workspace: string): Promise<void> {
    const startRes = await startFeatureRun({
      featureId: this.runId,
      projectRoot: workspace,
      actor: { kind: 'agent', host: 'bench' },
    });
    if (!startRes.ok) {
      throw new InfraError(`feature start failed: ${startRes.error.message}`);
    }
  }

  /** The scripted agent writes the failing test. In this fixture family the failing condition
   * is pre-wired (solution absent), so the phase gate observes the real assertion failure. */
  private async runRed(workspace: string, taskId: string): Promise<void> {
    const res = await runTddPhase({
      featureId: this.runId,
      projectRoot: workspace,
      taskId,
      phase: 'red',
      actor: { kind: 'agent', host: 'bench' },
    });
    if (!res.ok) {
      throw new InfraError(
        `red phase rejected (fixture miswired or protocol regression): ${res.error.message}`,
      );
    }
  }

  /** Writes the next scripted attempt, then runs the green gate. Returns true on exhaustion. */
  private async runGreen(workspace: string, taskId: string): Promise<boolean> {
    const attempt = this.attempts[Math.min(this.greenAttemptIndex, this.attempts.length - 1)]!;
    await writeSolution(workspace, attempt);
    const res = await runTddPhase({
      featureId: this.runId,
      projectRoot: workspace,
      taskId,
      phase: 'green',
      actor: { kind: 'agent', host: 'bench' },
    });
    this.greenAttemptIndex++;
    if (res.ok) return false;
    this.phaseRetries++;
    if (this.greenAttemptIndex < Math.max(this.attempts.length, this.maxPhaseAttempts)) {
      return false; // computeNextAction will offer task.green again
    }
    this.status = 'failed';
    this.summary = `green exhausted ${this.greenAttemptIndex} attempt(s) without a passing solution`;
    return true;
  }

  private async runRefactor(workspace: string, taskId: string): Promise<boolean> {
    const res = await runTddPhase({
      featureId: this.runId,
      projectRoot: workspace,
      taskId,
      phase: 'refactor',
      actor: { kind: 'agent', host: 'bench' },
    });
    if (res.ok) return false;
    this.phaseRetries++;
    if (this.phaseRetries < this.maxPhaseAttempts) return false;
    this.status = 'failed';
    this.summary = `refactor failed after ${this.phaseRetries} attempt(s)`;
    return true;
  }

  /** Whole-profile verification. Always terminal. */
  private async verify(workspace: string): Promise<boolean> {
    const finRes = await finalizeFeatureRun({
      featureId: this.runId,
      projectRoot: workspace,
      dryRun: false,
      actor: { kind: 'agent', host: 'bench' },
    });
    if (!finRes.ok) {
      this.status = 'failed';
      this.summary = `final verification refused: ${finRes.error.message.slice(0, 160)}`;
      return true;
    }
    this.verifyDurationMs = finRes.value.verification.checks.reduce(
      (a, c) => a + (c.durationMs ?? 0),
      0,
    );
    this.status = finRes.value.status === 'passed' ? 'passed' : 'failed';
    this.summary =
      this.status === 'passed'
        ? `verified in ${this.verifyDurationMs}ms after ${this.turns} protocol steps`
        : `final verification status: ${finRes.value.status}`;
    return true;
  }
}
