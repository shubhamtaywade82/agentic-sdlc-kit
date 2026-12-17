// packages/cli/src/application/agent/orchestrator/execution.ts
//
// One agent execution for one pending phase: one fresh attempt, the policy
// snapshot frozen into the request, the execution linked into the durable state.
// An execution that the gateway cannot start is a terminal failure; a started
// execution is returned for the evidence gate to judge. Agent claims are never
// evidence.

import {
  AGENT_EXECUTION_SCHEMA_VERSION,
  computePolicyHash,
  type AgentExecutionRequest,
  type AgentPolicySnapshot,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { assessRecovery } from '@agentic-sdlc-kit/core';
import type { StoredAgentExecution } from '../execution-store.js';
import { taskKindForPhase, buildInstructions } from './instructions.js';
import { policySnapshotFor } from './policy.js';
import { persistState, type PendingPhase, type RunContext } from './run-context.js';
import type { OrchestrationReport, OrchestrationState, TddPhase } from './types.js';

export type ExecutionOutcome =
  | { readonly kind: 'executed'; readonly execution: StoredAgentExecution }
  | { readonly kind: 'exit'; readonly result: Result<OrchestrationReport> };

function attemptFor(state: OrchestrationState, taskId: string, phase: TddPhase): number {
  return state.executions.filter((e) => e.taskId === taskId && e.phase === phase).length + 1;
}

function buildRequest(
  run: RunContext,
  pending: PendingPhase,
  executionId: string,
  snapshot: AgentPolicySnapshot,
): AgentExecutionRequest {
  const { state, opts, ctx } = run;
  return {
    schemaVersion: AGENT_EXECUTION_SCHEMA_VERSION,
    executionId,
    workflowRunId: state.runId,
    taskId: pending.taskId,
    providerId: opts.providerId,
    taskKind: taskKindForPhase(pending.phase),
    policyHash: computePolicyHash(snapshot),
    workspace: state.workspace,
    instructions: buildInstructions({
      featureId: opts.featureId,
      specTitle: ctx.specTitle,
      taskId: pending.taskId,
      phase: pending.phase,
      task: pending.task,
      ctx,
      workspace: state.workspace,
      recovery: assessRecovery(pending.runTask).hint,
    }),
    context: {
      specificationRef: ctx.specPath,
      planRef: ctx.planPath,
      relevantFiles: [...pending.task.likelyFiles],
      constraints: [...pending.task.acceptanceCriteria],
    },
    permissions: snapshot.permissions,
    budget: snapshot.budget,
    approvalPolicy: snapshot.approvalPolicy,
  };
}

async function recordStart(
  run: RunContext,
  pending: PendingPhase,
  executionId: string,
  attempt: number,
): Promise<void> {
  run.progress(`${pending.taskId} ${pending.phase}: agent execution ${executionId} (attempt ${attempt})`);
  run.state.executions = [
    ...run.state.executions,
    {
      executionId,
      taskId: pending.taskId,
      phase: pending.phase,
      attempt,
      startedAt: new Date().toISOString(),
      outcome: 'running',
    },
  ];
  await persistState(run, 'running');
}

function settleLink(run: RunContext, executionId: string, outcome: string): void {
  const link = run.state.executions.find((e) => e.executionId === executionId);
  if (!link) return;
  link.endedAt = new Date().toISOString();
  link.outcome = outcome;
}

export async function runAgentExecution(
  run: RunContext,
  pending: PendingPhase,
): Promise<ExecutionOutcome> {
  const attempt = attemptFor(run.state, pending.taskId, pending.phase);
  const executionId = `exec-${run.state.runId}-${pending.taskId}-${pending.phase}-${attempt}`;
  const snapshot = policySnapshotFor(run.opts, run.worktreeRoot);
  const request = buildRequest(run, pending, executionId, snapshot);

  await recordStart(run, pending, executionId, attempt);
  const execRes = await run.opts.gateway.start(request, {
    policySnapshot: snapshot,
    ...(run.opts.signal ? { signal: run.opts.signal } : {}),
  });
  settleLink(run, executionId, execRes.ok ? execRes.value.status : 'not-started');

  if (!execRes.ok) {
    await persistState(run, 'failed');
    return { kind: 'exit', result: { ok: false, error: execRes.error } };
  }
  await persistState(run, 'running');
  return { kind: 'executed', execution: execRes.value };
}
