// packages/cli/src/application/agent/gateway.ts
//
// Agent gateway (ADR-0019 v2 revision A + §4, PR3). The gateway sits
// between the orchestrator and every AgentProvider and owns everything
// durable about an execution:
//
//   - the ORIGINAL request, frozen and persisted BEFORE the provider is
//     called, so it can never drift between attempts (revision A);
//   - the canonical policy snapshot the execution was granted under, and
//     its hash — every event must echo it or be rejected (fail closed,
//     ADR-0020 §4);
//   - the event stream, persisted idempotently (dedupe on eventId) with
//     an audit trail of rejections and sequence anomalies (revision D);
//   - the final result, validated for correlation before it is trusted;
//   - gateway-enforced bounds the gateway can always keep: duration
//     (it owns the abort signal and cancels the provider) and tool-call
//     count (counted from tool.requested events). Exceeding an enforced
//     bound is a terminal outcome, never silent continuation.
//
// Providers are INJECTED. The shipped CLI registers none, so
// `kit feature <id> run` fails with AGENT_PROVIDER_NOT_CONFIGURED until a
// provider is configured (PR4 adds claude-code). Embedding code (tests,
// tooling) constructs the gateway with its own provider list.
//
// SECURITY: resume tokens are credentials (ADR-0020 §6). The gateway
// holds them in memory only and never writes them to the execution
// record. `resume(executionId, token)` is addressed by the persisted
// execution id; the original request is NEVER re-submitted to the
// provider on resume.
//
// Module layout: this file is the class and its public surface. The
// behaviour lives in ./gateway/ — options (public option shapes), context
// (shared state), persist (serialized record writes), start (admission and
// run), settlement (provider handle wiring and conclusions), accept-event
// (per-event policy screening), finalize (terminal state), checks (policy,
// capability and budget admission), resume (lookup), helpers.

import {
  AgentExecutionRequestSchema,
  Errors,
  type AgentExecutionRequest,
  type AgentProvider,
  type AgentProviderId,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import {
  listExecutionIds,
  loadExecution,
  readExecution,
  type StoredAgentExecution,
} from './execution-store.js';
import type { AgentGatewayOptions, StartExecutionOptions } from './gateway/options.js';
import type { GatewayContext } from './gateway/context.js';
import { formatIssues, isTerminal } from './gateway/helpers.js';
import { createPersister } from './gateway/persist.js';
import { loadResumable } from './gateway/resume.js';
import { prepareExecution, runStarted } from './gateway/start.js';
import { settleExecution } from './gateway/settlement.js';

export type { AgentGatewayOptions, StartExecutionOptions } from './gateway/options.js';

/** How long to wait for the provider to land its result after the gateway cancels. */
const DEFAULT_CANCEL_DRAIN_MS = 5_000;

export class AgentGateway {
  private readonly providers: Map<AgentProviderId, AgentProvider>;
  /** Resume tokens, held in memory ONLY (never persisted). */
  private readonly resumeTokens = new Map<string, string>();
  /**
   * In-flight execution controllers, so cancel() can reach them. start()
   * registers its controller before its first await, so an execution is
   * reachable before its record is persisted or its provider has started.
   */
  private readonly inFlight = new Map<string, AbortController>();
  /** Settlement of each start() still running, so cancel() can await an unsaved one. */
  private readonly starting = new Map<string, Promise<Result<StoredAgentExecution>>>();
  private readonly ctx: GatewayContext;

  constructor(opts: AgentGatewayOptions) {
    this.providers = new Map(opts.providers.map((p) => [p.id, p]));
    this.ctx = {
      projectRoot: opts.projectRoot,
      now: opts.now ?? (() => new Date()),
      drainMs: opts.drainMs ?? DEFAULT_CANCEL_DRAIN_MS,
      providers: this.providers,
      resumeTokens: this.resumeTokens,
      inFlight: this.inFlight,
      persist: createPersister(opts.projectRoot),
    };
  }

  hasProvider(id: string): boolean {
    return this.providers.has(id);
  }

  listProviders(): AgentProviderId[] {
    return [...this.providers.keys()];
  }

  /** The in-memory resume token for an execution, if one was issued. */
  resumeTokenFor(executionId: string): string | undefined {
    return this.resumeTokens.get(executionId);
  }

  async start(
    request: AgentExecutionRequest,
    opts: StartExecutionOptions,
  ): Promise<Result<StoredAgentExecution>> {
    // 1. Contract validation — a malformed request never reaches a provider.
    const parsed = AgentExecutionRequestSchema.safeParse(request);
    if (!parsed.success) {
      return {
        ok: false,
        error: Errors.contractInvalid(
          `Agent execution request failed contract validation: ${formatIssues(parsed.error.issues)}`,
        ),
      };
    }
    const valid = parsed.data;
    const id = valid.executionId;
    const controller = new AbortController();
    this.inFlight.set(id, controller);
    const run = this.startValidated(valid, opts, controller);
    this.starting.set(id, run);
    try {
      return await run;
    } finally {
      if (this.starting.get(id) === run) this.starting.delete(id);
      if (this.inFlight.get(id) === controller) this.inFlight.delete(id);
    }
  }

  private async startValidated(
    valid: AgentExecutionRequest,
    opts: StartExecutionOptions,
    controller: AbortController,
  ): Promise<Result<StoredAgentExecution>> {
    const prepared = await prepareExecution(this.ctx, valid, opts);
    if (!prepared.ok) return { ok: false, error: prepared.error };
    return runStarted(this.ctx, prepared.value, opts, controller);
  }

  /**
   * Resume a persisted execution by (executionId, resumeToken). The
   * original request is NOT re-submitted — the gateway already froze it
   * (revision A). The token is a credential: used, never stored.
   */
  async resume(executionId: string, resumeToken: string): Promise<Result<StoredAgentExecution>> {
    const found = await loadResumable(this.ctx, executionId);
    if (!found.ok) return { ok: false, error: found.error };
    const { existing, provider } = found.value;
    const execution: StoredAgentExecution = {
      ...existing,
      attempts: existing.attempts + 1,
      status: 'running',
      updatedAt: this.ctx.now().toISOString(),
    };
    const persistErr = await this.ctx.persist(execution);
    if (persistErr) return { ok: false, error: persistErr };

    const controller = new AbortController();
    const handle = await provider.resume(executionId, resumeToken);
    return await settleExecution(this.ctx, {
      initial: execution,
      handle,
      controller,
      budget: execution.request.budget,
    });
  }

  /** Cancel an execution (idempotent; unknown ids are an error, not a guess). */
  async cancel(executionId: string): Promise<Result<StoredAgentExecution>> {
    // Abort synchronously before awaiting storage or provider cancel to eliminate the kill-switch race.
    this.inFlight.get(executionId)?.abort();
    const loaded = await readExecution(this.ctx.projectRoot, executionId);
    if (loaded.status === 'corrupt') {
      return { ok: false, error: Errors.contractInvalid(loaded.error) };
    }
    if (loaded.status === 'missing') return this.cancelUnsaved(executionId);
    return this.cancelStored(loaded.value);
  }

  /**
   * An execution whose start() is still running but has not persisted its
   * record yet: abort it and return the record that start() settles on.
   * An id that is neither stored nor in flight stays an error.
   */
  private async cancelUnsaved(executionId: string): Promise<Result<StoredAgentExecution>> {
    const pending = this.starting.get(executionId);
    if (pending === undefined) {
      // start() may have persisted the record since the first lookup.
      const late = await loadExecution(this.ctx.projectRoot, executionId);
      if (late) return this.cancelStored(late);
      return {
        ok: false,
        error: Errors.contractInvalid(`Unknown agent execution '${executionId}'`),
      };
    }
    this.inFlight.get(executionId)?.abort();
    return pending;
  }

  private async cancelStored(existing: StoredAgentExecution): Promise<Result<StoredAgentExecution>> {
    const executionId = existing.executionId;
    this.inFlight.get(executionId)?.abort();
    if (isTerminal(existing.status)) return { ok: true, value: existing };
    const provider = this.providers.get(existing.providerId);
    if (provider) await provider.cancel(executionId); // unknown id: no-op by contract
    const now = this.ctx.now().toISOString();
    const execution: StoredAgentExecution = {
      ...existing,
      status: 'cancelled',
      completedAt: now,
      updatedAt: now,
    };
    const persistErr = await this.ctx.persist(execution);
    if (persistErr) return { ok: false, error: persistErr };
    return { ok: true, value: execution };
  }

  async getExecution(executionId: string): Promise<StoredAgentExecution | undefined> {
    return loadExecution(this.ctx.projectRoot, executionId);
  }

  async listExecutions(): Promise<StoredAgentExecution[]> {
    const out: StoredAgentExecution[] = [];
    for (const id of await listExecutionIds(this.ctx.projectRoot)) {
      const record = await loadExecution(this.ctx.projectRoot, id);
      if (record) out.push(record);
    }
    return out;
  }
}
