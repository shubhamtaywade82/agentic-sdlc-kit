// packages/cli/src/application/agent/gateway/finalize.ts
//
// Writes an execution's terminal state. If a terminal record already exists
// (for example, a cancel landed first), that record is returned unchanged:
// the first terminal outcome wins.

import type { AgentExecutionResult, KitError, Result } from '@agentic-sdlc-kit/contracts';
import { loadExecution, type StoredAgentExecution } from '../execution-store.js';
import type { GatewayContext } from './context.js';
import { isTerminal, scrubResultForDisk } from './helpers.js';

export interface FinalOutcome {
  status: StoredAgentExecution['status'];
  result?: AgentExecutionResult;
  providerReportedStatus?: AgentExecutionResult['status'];
  gatewayNotes?: string[];
  error?: KitError;
}

export async function finalize(
  ctx: GatewayContext,
  current: StoredAgentExecution,
  outcome: FinalOutcome,
): Promise<Result<StoredAgentExecution>> {
  const stored = await loadExecution(ctx.projectRoot, current.executionId);
  if (stored && isTerminal(stored.status)) {
    return { ok: true, value: stored };
  }
  const now = ctx.now().toISOString();
  const final: StoredAgentExecution = {
    ...current,
    status: outcome.status,
    // RESUME TOKENS ARE CREDENTIALS (ADR-0020 §6.8): the gateway may hold
    // them in memory but must NEVER write them to the execution record.
    // The session id is not secret and stays; the token is scrubbed from
    // the persisted copy of the result.
    ...(outcome.result !== undefined ? { result: scrubResultForDisk(outcome.result) } : {}),
    ...(outcome.providerReportedStatus !== undefined
      ? { providerReportedStatus: outcome.providerReportedStatus }
      : {}),
    ...(outcome.gatewayNotes !== undefined ? { gatewayNotes: outcome.gatewayNotes } : {}),
    completedAt: now,
    updatedAt: now,
  };
  const persistErr = await ctx.persist(final);
  if (persistErr) return { ok: false, error: persistErr };
  if (outcome.error) return { ok: false, error: outcome.error };
  return { ok: true, value: final };
}
