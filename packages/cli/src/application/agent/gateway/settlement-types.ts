// packages/cli/src/application/agent/gateway/settlement-types.ts
//
// Types shared by the settlement wiring (settlement.ts) and its conclusions
// (conclude.ts). Kept in their own module so neither imports the other.

import type { AgentExecutionHandle, AgentExecutionResult, ExecutionBudget } from '@agentic-sdlc-kit/contracts';
import type { StoredAgentExecution } from '../execution-store.js';

export type Settlement =
  | { readonly kind: 'result'; readonly result: AgentExecutionResult }
  | { readonly kind: 'breach' }
  | { readonly kind: 'transport' };

export interface SettlementInput {
  readonly initial: StoredAgentExecution;
  readonly handle: AgentExecutionHandle;
  readonly controller: AbortController;
  readonly budget: ExecutionBudget;
}
