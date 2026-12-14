// packages/cli/src/application/agent/orchestrator/report.ts
//
// The report every terminal outcome returns, and the one-line summary of a
// non-completed agent execution.

import type { Result, VerificationReport } from '@agentic-sdlc-kit/contracts';
import type { FeatureRunState } from '@agentic-sdlc-kit/core';
import type { StoredAgentExecution } from '../execution-store.js';
import type { OrchestrationReport, OrchestrationState, OrchestrationTaskSummary } from './types.js';

export function summaryMessage(execution: StoredAgentExecution): string {
  const detail = execution.result?.errors.map((e) => `${e.code}: ${e.message}`).join('; ');
  return `Agent execution ${execution.executionId} ended as '${execution.status}'${detail ? ` (${detail})` : ''} — the task phase was not advanced.`;
}

export interface ReportInput {
  readonly state: OrchestrationState;
  readonly worktreeRoot: string;
  readonly runState: Result<FeatureRunState>;
  readonly verification: VerificationReport | undefined;
  readonly message: string;
}

export async function buildReport(input: ReportInput): Promise<Result<OrchestrationReport>> {
  const { state, worktreeRoot, runState, verification, message } = input;
  if (!runState.ok) return runState;
  const tasks: OrchestrationTaskSummary[] = Object.values(runState.value.tasks).map((t) => ({
    taskId: t.taskId,
    phase: t.phase,
    completed: t.phase === 'completed',
    records: t.records.length,
  }));
  return {
    ok: true,
    value: {
      featureId: state.featureId,
      runId: state.runId,
      providerId: state.providerId,
      workspace: state.workspace,
      status: state.status,
      message,
      tasks,
      executions: state.executions.map((e) => ({ ...e })),
      ...(verification ? { verification } : {}),
      worktreePath: worktreeRoot,
      startedAt: state.startedAt,
      ...(state.completedAt ? { completedAt: state.completedAt } : {}),
    },
  };
}
