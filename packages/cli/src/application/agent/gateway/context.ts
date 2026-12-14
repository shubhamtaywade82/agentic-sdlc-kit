// packages/cli/src/application/agent/gateway/context.ts
//
// The gateway's shared state, passed by reference to every gateway module.
// The maps are the gateway's own instances (not copies), so a change made by
// one module is visible to cancel() and to the class.

import type { AgentProvider, AgentProviderId, KitError } from '@agentic-sdlc-kit/contracts';
import type { StoredAgentExecution } from '../execution-store.js';

export interface GatewayContext {
  readonly projectRoot: string;
  /** Injectable clock for deterministic tests. */
  readonly now: () => Date;
  /** Bounded drain window after a cancel/timeout before the gateway concludes. */
  readonly drainMs: number;
  readonly providers: Map<AgentProviderId, AgentProvider>;
  /** Resume tokens, held in memory ONLY (never persisted). */
  readonly resumeTokens: Map<string, string>;
  /** In-flight execution controllers, so cancel() can reach them. */
  readonly inFlight: Map<string, AbortController>;
  /** Serialized, idempotent-by-order write of one execution record. */
  persist(execution: StoredAgentExecution): Promise<KitError | undefined>;
}
