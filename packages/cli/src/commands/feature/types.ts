// packages/cli/src/commands/feature/types.ts
//
// Types shared by the feature command modules: the TDD phase set, the
// invocation bundle every action receives, the orchestration plan, and the
// options accepted by createFeatureCommand.

import type { runStrengthPhase } from '@agentic-sdlc-kit/core';
import type { AgentProvider, JournalActor } from '@agentic-sdlc-kit/contracts';
import type { AgentGateway } from '../../application/agent/index.js';
import type { CommandContext } from '../types.js';

/** `baseline` is the first phase of a refactor story (ADR-0041, KIT-026). */
export const PHASES = ['red', 'green', 'refactor', 'baseline'] as const;
export type Phase = (typeof PHASES)[number];

export function isPhase(action: string): action is Phase {
  return (PHASES as readonly string[]).includes(action);
}

/** The strength stage's report: the evidence record plus the gate decision. */
export type StrengthReport = Extract<Awaited<ReturnType<typeof runStrengthPhase>>, { ok: true }>['value'];

export interface FeatureCommandOptions {
  /**
   * Agent providers injectable for Mode 1 (`run`) — used by embedding
   * code and tests. When omitted, the shipped CLI registers the secure
   * claude-code provider (PR4) against the resolved project root.
   */
  readonly agentProviders?: ReadonlyArray<AgentProvider>;
}

/** Everything one `kit feature` invocation carries into its action. */
export interface Invocation {
  readonly ctx: CommandContext;
  readonly root: string;
  readonly featureId: string;
  readonly action: string;
  readonly positional: readonly string[];
  readonly isJson: boolean;
  readonly actor: JournalActor;
}

/** What Mode 1 orchestrates: the gateway, the declared provider, and the optional duration budget. */
export interface OrchestrationPlan {
  readonly gateway: AgentGateway;
  readonly providerId: string;
  readonly maxDurationMs: string | undefined;
}
