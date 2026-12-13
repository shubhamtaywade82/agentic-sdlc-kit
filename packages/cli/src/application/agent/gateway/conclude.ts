// packages/cli/src/application/agent/gateway/conclude.ts
//
// Settlement conclusions: once the race has resolved, decide the terminal
// outcome and hand it to finalize(). Every path that ends an execution is
// here; the order of checks is the contract and is kept as written:
//
//   transport failure -> breach (timed_out | cancelled) -> provider result,
//   where a duration breach or an abort keeps the provider's report verbatim,
//   and otherwise the result must parse, correlate, and fit the tool budget.

import {
  AgentExecutionResultSchema,
  Errors,
  type AgentExecutionResult,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { loadExecution, type StoredAgentExecution } from '../execution-store.js';
import type { GatewayContext } from './context.js';
import { finalize } from './finalize.js';
import { formatIssues } from './helpers.js';
import type { Settlement, SettlementInput } from './settlement-types.js';

/** Everything a conclusion may read, captured once the race has resolved. */
export interface ConcludeInput {
  readonly ctx: GatewayContext;
  readonly input: SettlementInput;
  readonly current: StoredAgentExecution;
  readonly toolCalls: number;
  readonly durationBreached: boolean;
}

export function concludeSettlement(
  c: ConcludeInput,
  settlement: Settlement,
): Promise<Result<StoredAgentExecution>> {
  if (settlement.kind === 'transport') return concludeTransport(c);
  if (settlement.kind === 'breach') return concludeBreach(c);
  return concludeResult(c, settlement.result);
}

function concludeTransport(c: ConcludeInput): Promise<Result<StoredAgentExecution>> {
  const { current } = c;
  return finalize(c.ctx, current, {
    status: 'interrupted',
    gatewayNotes: [
      ...current.gatewayNotes,
      'gateway: handle.result() rejected — transport-level failure (provider unreachable or handle contract violated)',
    ],
    error: Errors.internal(
      `Provider '${current.providerId}' transport-level failure for execution ` +
        `'${current.executionId}' — recorded as interrupted, never completed`,
    ),
  });
}

/**
 * The provider did not land a result inside the drain window. If the
 * duration budget fired, the outcome is timed_out; any other abort is a
 * cancellation. Either way it is terminal — a hung execution is never left
 * "running".
 */
function concludeBreach(c: ConcludeInput): Promise<Result<StoredAgentExecution>> {
  const outcome: StoredAgentExecution['status'] = c.durationBreached ? 'timed_out' : 'cancelled';
  reportLateResult(c, outcome);
  return finalize(c.ctx, c.current, {
    status: outcome,
    gatewayNotes: [...c.current.gatewayNotes, breachNote(c)],
  });
}

function breachNote(c: ConcludeInput): string {
  return c.durationBreached
    ? `gateway: duration budget of ${c.input.budget.maxDurationMs}ms exceeded (gateway-enforced; provider cancelled)`
    : `gateway: execution aborted and the provider landed no result within the ${c.ctx.drainMs}ms drain window — concluded cancelled`;
}

/** If the provider's own result lands after the breach, record what it reported verbatim; the enforced outcome stands. */
function reportLateResult(c: ConcludeInput, outcome: StoredAgentExecution['status']): void {
  void c.input.handle
    .result()
    .then(async (late) => {
      const stored = await loadExecution(c.ctx.projectRoot, c.current.executionId);
      if (stored && stored.status === outcome && !stored.providerReportedStatus) {
        await c.ctx.persist({ ...stored, providerReportedStatus: late.status });
      }
    })
    .catch(() => undefined);
}

/** A provider result arrived: the duration budget, an abort, or the result's own validity decides. */
function concludeResult(c: ConcludeInput, rawResult: AgentExecutionResult): Promise<Result<StoredAgentExecution>> {
  if (c.durationBreached) return drainedAfterBudget(c, rawResult);
  if (c.input.controller.signal.aborted) return drainedAfterAbort(c, rawResult);
  return concludeValidated(c, rawResult);
}

/**
 * The duration budget fired but the provider still landed a result inside
 * the drain window: the enforced outcome is timed_out. The provider's report
 * is kept verbatim, but a budget breach is not negotiable.
 */
function drainedAfterBudget(c: ConcludeInput, rawResult: AgentExecutionResult): Promise<Result<StoredAgentExecution>> {
  const drained = AgentExecutionResultSchema.safeParse(rawResult);
  return finalize(c.ctx, c.current, {
    status: 'timed_out',
    ...(drained.success ? { result: drained.data } : {}),
    ...(drained.success ? { providerReportedStatus: drained.data.status } : {}),
    gatewayNotes: [
      ...c.current.gatewayNotes,
      `gateway: duration budget of ${c.input.budget.maxDurationMs}ms exceeded (gateway-enforced; provider cancelled)`,
      ...(drained.success
        ? [`gateway: provider reported '${drained.data.status}' within the drain window — recorded verbatim`]
        : []),
    ],
  });
}

function drainedAfterAbort(c: ConcludeInput, rawResult: AgentExecutionResult): Promise<Result<StoredAgentExecution>> {
  const drained = AgentExecutionResultSchema.safeParse(rawResult);
  return finalize(c.ctx, c.current, {
    status: 'cancelled',
    ...(drained.success ? { result: drained.data } : {}),
    ...(drained.success ? { providerReportedStatus: drained.data.status } : {}),
    gatewayNotes: [...c.current.gatewayNotes, 'gateway: execution aborted by cancellation before settlement'],
  });
}

/** The result must parse and correlate to THIS execution, and fit the tool-call budget. */
function concludeValidated(c: ConcludeInput, rawResult: AgentExecutionResult): Promise<Result<StoredAgentExecution>> {
  const parsed = AgentExecutionResultSchema.safeParse(rawResult);
  if (!parsed.success) return concludeInvalid(c, parsed.error.issues);
  const result = parsed.data;
  if (result.executionId !== c.current.executionId) return concludeUncorrelated(c, result.executionId);
  if (c.toolCalls > c.input.budget.maxToolCalls) return concludeToolBudget(c, result);

  // A session resume token is a credential: memory only, never the record.
  if (result.session?.resumeToken) {
    c.ctx.resumeTokens.set(result.executionId, result.session.resumeToken);
  }
  return finalize(c.ctx, c.current, { status: result.status, result });
}

function concludeInvalid(
  c: ConcludeInput,
  issues: Parameters<typeof formatIssues>[0],
): Promise<Result<StoredAgentExecution>> {
  const { current } = c;
  return finalize(c.ctx, current, {
    status: 'interrupted',
    gatewayNotes: [
      ...current.gatewayNotes,
      `gateway: provider result failed contract validation: ${formatIssues(issues)}`,
    ],
    error: Errors.contractInvalid(
      `Provider '${current.providerId}' returned an invalid result for ${current.executionId}`,
    ),
  });
}

function concludeUncorrelated(c: ConcludeInput, claimedId: string): Promise<Result<StoredAgentExecution>> {
  const { current } = c;
  return finalize(c.ctx, current, {
    status: 'interrupted',
    gatewayNotes: [
      ...current.gatewayNotes,
      `gateway: result claims executionId '${claimedId}' — correlation refused`,
    ],
    error: Errors.contractInvalid(
      `Provider result for execution '${current.executionId}' claims to be for ` +
        `'${claimedId}' — refusing to trust it`,
    ),
  });
}

/** Tool-call budget (gateway-enforced): counted from tool.requested events. */
function concludeToolBudget(c: ConcludeInput, result: AgentExecutionResult): Promise<Result<StoredAgentExecution>> {
  const { current } = c;
  c.input.controller.abort();
  void c.ctx.providers.get(current.providerId)?.cancel(current.executionId);
  return finalize(c.ctx, current, {
    status: 'failed',
    result,
    gatewayNotes: [
      ...current.gatewayNotes,
      `gateway: tool-call budget of ${c.input.budget.maxToolCalls} exceeded (${c.toolCalls} tool calls observed)`,
    ],
  });
}
