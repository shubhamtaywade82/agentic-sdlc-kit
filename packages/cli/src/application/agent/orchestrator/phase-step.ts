// packages/cli/src/application/agent/orchestrator/phase-step.ts
//
// The phase loop. Each step derives the pending phase from the RUN STATE (the
// authority, not a cached pointer), guards the control plane, runs one agent
// execution, and judges its claim. The loop ends on completion, cancellation,
// an evidence rejection, or a terminal refusal.

import { captureRunStateDigest, getFeatureRunState, runTddPhase } from '@agentic-sdlc-kit/core';
import { judgeExecution } from './evidence.js';
import { runAgentExecution } from './execution.js';
import {
  controlPlaneRefusal,
  persistState,
  planInvalid,
  type LoopEnd,
  type PendingPhase,
  type RunContext,
  type Step,
  type Terminal,
} from './run-context.js';
import type { TddPhase } from './types.js';

async function resolvePending(run: RunContext): Promise<PendingPhase | Terminal> {
  const { opts, ctx } = run;
  const current = await getFeatureRunState(run.worktreeRoot, opts.featureId);
  if (!current.ok) return { kind: 'exit', result: current };
  const pendingId = ctx.executionOrder.find(
    (id) => (current.value.tasks[id]?.phase ?? 'red') !== 'completed',
  );
  if (!pendingId) return { kind: 'complete' };

  const runTask = current.value.tasks[pendingId];
  if (!runTask) {
    return {
      kind: 'exit',
      result: planInvalid(
        `Task ${pendingId} is in the plan's execution order but not in the run state — ` +
          `the plan and run state have diverged; refusing to continue`,
      ),
    };
  }
  const task = ctx.taskDefs.get(pendingId);
  if (!task) {
    return {
      kind: 'exit',
      result: planInvalid(`Task ${pendingId} has no definition in the plan for ${opts.featureId}`),
    };
  }
  return { kind: 'pending', taskId: pendingId, phase: runTask.phase as TddPhase, runTask, task };
}

/**
 * KIT-026: the Baseline of a refactor story. The kit runs the full profile itself, so the journal names the
 * kit as the actor, and the run-state digest is re-captured afterwards exactly as for an agent phase: the
 * baseline is a Kit transition, not tampering.
 */
async function stepBaseline(run: RunContext, pending: PendingPhase): Promise<Step> {
  run.progress(`${pending.taskId} baseline: running the full verification profile`);
  const baselineRes = await runTddPhase({
    featureId: run.opts.featureId,
    projectRoot: run.worktreeRoot,
    taskId: pending.taskId,
    phase: 'baseline',
    actor: { kind: 'kit' },
  });
  const nextRunDigest = await captureRunStateDigest(run.worktreeRoot, run.opts.featureId);
  if (!nextRunDigest.ok) {
    await persistState(run, 'failed');
    return { kind: 'exit', result: nextRunDigest };
  }
  run.state.controlPlaneDigests!.runState = nextRunDigest.value;
  if (!baselineRes.ok) {
    // A failed baseline is a phase-gate rejection, persisted and reported like an agent phase's.
    const message = `baseline verification failed: ${baselineRes.error.message}`;
    await persistState(run, 'phase_gate_rejected');
    run.progress(`${pending.taskId} baseline: REJECTED by the evidence gate — ${message}`);
    return { kind: 'rejected', message };
  }
  await persistState(run, 'running');
  run.progress(`${pending.taskId} baseline: full profile passed — phase advanced`);
  return { kind: 'continue' };
}

async function stepPhase(run: RunContext): Promise<Step> {
  const refusal = await controlPlaneRefusal(run);
  if (refusal) return { kind: 'exit', result: refusal };
  const pending = await resolvePending(run);
  if (pending.kind !== 'pending') return pending;
  // Baseline is a deterministic Kit verification step, not an agent coding task.
  if (pending.phase === 'baseline') return stepBaseline(run, pending);
  const executed = await runAgentExecution(run, pending);
  if (executed.kind === 'exit') return executed;
  return judgeExecution(run, pending, executed.execution);
}

/** Runs steps until a terminal outcome. Cancellation is checked before each step. */
export async function runPhaseLoop(run: RunContext): Promise<LoopEnd> {
  while (true) {
    if (run.opts.signal?.aborted) return { kind: 'aborted' };
    const step = await stepPhase(run);
    if (step.kind !== 'continue') return step;
  }
}
