// packages/cli/src/application/agent/gateway/start.ts
//
// The start path, in order: admit the request (provider configured, frozen
// policy chain, capability grant, budget enforceability), persist the ORIGINAL
// request before any provider call, then run the provider under the gateway's
// controller, which links the external signal and the duration budget.

import {
  Errors,
  type AgentExecutionRequest,
  type AgentProvider,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { readExecution, type StoredAgentExecution } from '../execution-store.js';
import { checkBudgetEnforceability, checkCapabilityGrant, validatePolicyChain } from './checks.js';
import type { GatewayContext } from './context.js';
import { finalize } from './finalize.js';
import type { StartExecutionOptions } from './options.js';
import { settleExecution } from './settlement.js';

export interface Prepared {
  readonly provider: AgentProvider;
  readonly execution: StoredAgentExecution;
}

/** Admission then record creation. Nothing reaches a provider from here. */
export async function prepareExecution(
  ctx: GatewayContext,
  valid: AgentExecutionRequest,
  opts: StartExecutionOptions,
): Promise<Result<Prepared>> {
  const admitted = await admit(ctx, valid, opts);
  if (!admitted.ok) return { ok: false, error: admitted.error };
  const created = await recordInitial(ctx, valid, opts);
  if (!created.ok) return { ok: false, error: created.error };
  return { ok: true, value: { provider: admitted.value, execution: created.value } };
}

/** Steps: provider configured, policy chain, capability grant, budget enforceability. */
async function admit(
  ctx: GatewayContext,
  valid: AgentExecutionRequest,
  opts: StartExecutionOptions,
): Promise<Result<AgentProvider>> {
  const provider = ctx.providers.get(valid.providerId);
  if (!provider) {
    const registered = [...ctx.providers.keys()].join(', ') || 'none';
    return {
      ok: false,
      error: Errors.agentProviderNotConfigured(
        `No agent provider '${valid.providerId}' is configured ` +
          `(registered: ${registered}). ` +
          `Mode 1 execution requires a provider; it will not fall back to ` +
          `pretending a manual workflow completed.`,
      ),
    };
  }
  const policyCheck = validatePolicyChain(valid, opts.policySnapshot);
  if (!policyCheck.ok) return { ok: false, error: policyCheck.error };

  const caps = await provider.capabilities();
  const capCheck = checkCapabilityGrant(valid, caps);
  if (!capCheck.ok) return { ok: false, error: capCheck.error };
  const budgetCheck = checkBudgetEnforceability(valid.budget, caps, provider.id);
  if (!budgetCheck.ok) return { ok: false, error: budgetCheck.error };
  return { ok: true, value: provider };
}

/** Refuse to overwrite a corrupted prior record; persist the ORIGINAL request cleanly. */
async function recordInitial(
  ctx: GatewayContext,
  valid: AgentExecutionRequest,
  opts: StartExecutionOptions,
): Promise<Result<StoredAgentExecution>> {
  const prior = await readExecution(ctx.projectRoot, valid.executionId);
  if (prior.status === 'corrupt') {
    return { ok: false, error: Errors.contractInvalid(prior.error) };
  }
  const createdAt = ctx.now().toISOString();
  const execution: StoredAgentExecution = {
    executionId: valid.executionId,
    workflowRunId: valid.workflowRunId,
    taskId: valid.taskId,
    providerId: valid.providerId,
    policyHash: valid.policyHash,
    policySnapshot: opts.policySnapshot,
    request: valid,
    status: 'running',
    attempts: 1,
    events: [],
    eventAudit: [],
    gatewayNotes: [],
    createdAt,
    updatedAt: createdAt,
  };
  const persistErr = await ctx.persist(execution);
  if (persistErr) return { ok: false, error: persistErr };
  return { ok: true, value: execution };
}

/**
 * Runs an admitted execution. An execution cancelled or aborted before this
 * point never reaches the provider: its request is on disk and it ends
 * cancelled here.
 */
export async function runStarted(
  ctx: GatewayContext,
  prepared: Prepared,
  opts: StartExecutionOptions,
  controller: AbortController,
): Promise<Result<StoredAgentExecution>> {
  const { provider, execution } = prepared;
  const onExternalAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    if (controller.signal.aborted) {
      return await finalize(ctx, execution, {
        status: 'cancelled',
        gatewayNotes: [...execution.gatewayNotes, 'gateway: cancelled before the provider started'],
      });
    }
    const handle = await provider.start(execution.request, controller.signal);
    return await settleExecution(ctx, {
      initial: execution,
      handle,
      controller,
      budget: execution.request.budget,
    });
  } finally {
    if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
  }
}
