// packages/cli/src/application/agent/gateway/options.ts
//
// Public option shapes of the gateway. Re-exported by ../gateway.ts.

import type { AgentPolicySnapshot, AgentProvider } from '@agentic-sdlc-kit/contracts';

export interface AgentGatewayOptions {
  /** Providers this gateway can dispatch to. Empty = nothing configured. */
  readonly providers: ReadonlyArray<AgentProvider>;
  /** Project root; execution records persist under .ai-kit/state/. */
  readonly projectRoot: string;
  /** Injectable clock for deterministic tests. */
  readonly now?: () => Date;
  /** Bounded drain window after a cancel/timeout before the gateway concludes (default 5s). */
  readonly drainMs?: number;
}

export interface StartExecutionOptions {
  /**
   * The canonical policy snapshot freezing what this execution may do.
   * Must equal the request's inline permissions/budget/approvalPolicy,
   * and request.policyHash must be computePolicyHash(snapshot).
   */
  readonly policySnapshot: AgentPolicySnapshot;
  /** External cancellation (SIGINT, orchestrator shutdown). */
  readonly signal?: AbortSignal;
}
