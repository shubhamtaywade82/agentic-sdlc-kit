// packages/cli/src/application/agent/gateway/settlement.ts
//
// Wires a provider handle into the durable record: subscribe events, race the
// result against the duration budget, count tool calls, then hand the settled
// state to conclude.ts. `handle.result()` rejecting is a transport-level
// failure: the record ends `interrupted`, never `completed`.
//
// Ordering is part of the contract and is kept as written: events are
// subscribed before the execution is registered as in-flight; the duration
// timer is armed before the abort-drain listener; an abort that happened
// while the provider was starting is handled after both are in place.

import type { AgentEventSink, Result } from '@agentic-sdlc-kit/contracts';
import type { StoredAgentExecution } from '../execution-store.js';
import { acceptEvent } from './accept-event.js';
import { concludeSettlement } from './conclude.js';
import type { GatewayContext } from './context.js';
import type { Settlement, SettlementInput } from './settlement-types.js';

export type { SettlementInput } from './settlement-types.js';

export async function settleExecution(
  ctx: GatewayContext,
  input: SettlementInput,
): Promise<Result<StoredAgentExecution>> {
  return new SettlementRun(ctx, input).execute();
}

class SettlementRun {
  private current: StoredAgentExecution;
  private lastAcceptedSequence = 0;
  private toolCalls = 0;
  private durationBreached = false;
  private durationTimer: ReturnType<typeof setTimeout> | undefined;
  private drainTimer: ReturnType<typeof setTimeout> | undefined;
  private breachNotifier: (() => void) | undefined;
  private readonly breach: Promise<void>;
  private unsubscribe: () => void = () => undefined;

  constructor(
    private readonly ctx: GatewayContext,
    private readonly input: SettlementInput,
  ) {
    this.current = input.initial;
    this.breach = new Promise<void>((resolve) => {
      this.breachNotifier = resolve;
    });
  }

  async execute(): Promise<Result<StoredAgentExecution>> {
    this.subscribe();
    this.ctx.inFlight.set(this.input.initial.executionId, this.input.controller);
    this.armDuration();
    this.wireAbortDrain();
    const settlement = await this.race();
    this.dispose();
    return concludeSettlement(
      {
        ctx: this.ctx,
        input: this.input,
        current: this.current,
        toolCalls: this.toolCalls,
        durationBreached: this.durationBreached,
      },
      settlement,
    );
  }

  // ---- wiring ------------------------------------------------------------

  private readonly sink: AgentEventSink = (event: unknown): void => {
    const outcome = acceptEvent(this.ctx, this.current, event, this.lastAcceptedSequence);
    this.current = outcome.execution;
    this.lastAcceptedSequence = outcome.lastAcceptedSequence;
    if (outcome.toolCall) this.toolCalls += 1;
  };

  private subscribe(): void {
    this.unsubscribe = this.input.handle.events(this.sink);
  }

  /** Gateway-enforced duration: abort, cancel, then allow a bounded drain. */
  private armDuration(): void {
    this.durationTimer = setTimeout(() => this.onDurationBudget(), this.input.budget.maxDurationMs);
  }

  private onDurationBudget(): void {
    this.durationBreached = true;
    this.input.controller.abort();
    void this.ctx.providers.get(this.current.providerId)?.cancel(this.current.executionId);
    this.breachNotifier?.();
  }

  /**
   * Any OTHER abort (external signal, gateway.cancel) also starts the bounded
   * drain: the provider gets the window to land its own result; if it never
   * does, the gateway concludes cancelled.
   */
  private readonly onAbortDrain = (): void => this.breachNotifier?.();

  private wireAbortDrain(): void {
    const { controller } = this.input;
    controller.signal.addEventListener('abort', this.onAbortDrain, { once: true });
    // Aborted while the provider was still starting (cancel or external
    // abort): the listener above never fires for a past abort, so tell the
    // provider now and start the bounded drain.
    if (controller.signal.aborted) {
      void this.ctx.providers.get(this.current.providerId)?.cancel(this.current.executionId);
      this.onAbortDrain();
    }
  }

  /** Resolves with whichever comes first: the provider's result, a transport failure, or the drain window closing. */
  private race(): Promise<Settlement> {
    return new Promise<Settlement>((resolve) => {
      let settled = false;
      const settle = (value: Settlement): void => {
        if (settled) return;
        settled = true;
        clearTimeout(this.durationTimer);
        if (this.drainTimer) clearTimeout(this.drainTimer);
        resolve(value);
      };
      void this.input.handle
        .result()
        .then((result) => settle({ kind: 'result', result }))
        .catch(() => settle({ kind: 'transport' }));
      void this.breach.then(() => {
        this.drainTimer = setTimeout(() => settle({ kind: 'breach' }), this.ctx.drainMs);
      });
    });
  }

  private dispose(): void {
    clearTimeout(this.durationTimer);
    if (this.drainTimer) clearTimeout(this.drainTimer);
    this.input.controller.signal.removeEventListener('abort', this.onAbortDrain);
    this.unsubscribe();
    this.ctx.inFlight.delete(this.input.initial.executionId);
  }
}
