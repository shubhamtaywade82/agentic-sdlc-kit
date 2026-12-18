// packages/cli/src/application/agent/orchestrator/evidence.ts
//
// Judges what an execution claimed. A non-completed execution is terminal for
// this invocation and never advances the phase. A `completed` claim is handed to
// the SAME evidence gate Mode 2 uses (runTddPhase), which is the only authority:
// a provider `completed` result is never sufficient (ADR-0018).

import type { Result } from '@agentic-sdlc-kit/contracts';
import { captureRunStateDigest, getFeatureRunState, runTddPhase } from '@agentic-sdlc-kit/core';
import type { StoredAgentExecution } from '../execution-store.js';
import { buildReport, summaryMessage } from './report.js';
import { controlPlaneRefusal, persistState, type PendingPhase, type RunContext, type Step } from './run-context.js';
import type { OrchestrationReport, OrchestrationStatus } from './types.js';

async function stopNonCompleted(run: RunContext, execution: StoredAgentExecution): Promise<Step> {
  await persistState(run, execution.status as OrchestrationStatus);
  const result: Result<OrchestrationReport> = await buildReport({
    state: run.state,
    worktreeRoot: run.worktreeRoot,
    runState: await getFeatureRunState(run.worktreeRoot, run.opts.featureId),
    verification: undefined,
    message: summaryMessage(execution),
  });
  return { kind: 'exit', result };
}

async function verifyClaim(run: RunContext, pending: PendingPhase): Promise<Step> {
  run.progress(`${pending.taskId} ${pending.phase}: agent completed — verifying evidence`);
  const gateRes = await runTddPhase({
    featureId: run.opts.featureId,
    projectRoot: run.worktreeRoot,
    taskId: pending.taskId,
    phase: pending.phase as 'red' | 'green' | 'refactor',
    actor: { kind: 'kit' },
  });
  const nextRunDigest = await captureRunStateDigest(run.worktreeRoot, run.opts.featureId);
  if (!nextRunDigest.ok) {
    await persistState(run, 'failed');
    return { kind: 'exit', result: nextRunDigest };
  }
  run.state.controlPlaneDigests!.runState = nextRunDigest.value;
  await persistState(run, 'running');
  if (!gateRes.ok) {
    const message = gateRes.error.message;
    await persistState(run, 'phase_gate_rejected');
    run.progress(`${pending.taskId} ${pending.phase}: REJECTED by the evidence gate — ${message}`);
    return { kind: 'rejected', message };
  }
  run.progress(`${pending.taskId} ${pending.phase}: evidence accepted — phase advanced`);
  return { kind: 'continue' };
}

export async function judgeExecution(
  run: RunContext,
  pending: PendingPhase,
  execution: StoredAgentExecution,
): Promise<Step> {
  const refusal = await controlPlaneRefusal(run);
  if (refusal) return { kind: 'exit', result: refusal };
  if (execution.status !== 'completed') return stopNonCompleted(run, execution);
  return verifyClaim(run, pending);
}
