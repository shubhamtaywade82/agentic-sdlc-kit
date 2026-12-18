// packages/cli/src/application/agent/orchestrator/types.ts
//
// Public types of the Mode 1 orchestrator: the persisted run state, the report
// it returns, and the options it accepts. Re-exported unchanged by
// `../orchestrator.ts`.

import type {
  AgentCapability,
  ExecutionWorkspace,
  VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import type { ControlPlaneDigests } from '@agentic-sdlc-kit/core';
import type { AgentGateway } from '../gateway.js';

export type OrchestrationStatus =
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'timed_out'
  | 'interrupted'
  | 'needs_approval'
  | 'phase_gate_rejected'
  | 'verification_failed';

export type TddPhase = 'red' | 'green' | 'refactor' | 'baseline';

/** One agent execution, linked to the workflow task and phase it served. */
export interface OrchestrationExecutionLink {
  readonly executionId: string;
  readonly taskId: string;
  readonly phase: TddPhase;
  readonly attempt: number;
  readonly startedAt: string;
  endedAt?: string;
  /** Final stored-execution status ('running' while in flight). */
  outcome: string;
}

/** Persisted at .ai-kit/state/orchestrations/<featureId>.json (main root). */
export interface OrchestrationState {
  readonly schemaVersion: 1;
  readonly featureId: string;
  readonly runId: string;
  readonly providerId: string;
  workspace: ExecutionWorkspace;
  status: OrchestrationStatus;
  readonly startedAt: string;
  updatedAt: string;
  completedAt?: string;
  executions: OrchestrationExecutionLink[];
  /** Honest record of orchestration-level events (workspace recreated, …). */
  notes: string[];
  /** Host-anchored SHA-256 digests of worktree control-plane files. */
  controlPlaneDigests?: ControlPlaneDigests;
}

export interface OrchestrationTaskSummary {
  readonly taskId: string;
  readonly phase: string;
  readonly completed: boolean;
  readonly records: number;
}

export interface OrchestrationReport {
  readonly featureId: string;
  readonly runId: string;
  readonly providerId: string;
  readonly workspace: ExecutionWorkspace;
  readonly status: OrchestrationStatus;
  readonly message: string;
  readonly tasks: readonly OrchestrationTaskSummary[];
  readonly executions: readonly OrchestrationExecutionLink[];
  /** Final whole-profile verification, when the run reached finalize. */
  readonly verification?: VerificationReport;
  readonly worktreePath: string;
  readonly startedAt: string;
  readonly completedAt?: string;
}

export interface FeatureOrchestrationOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  readonly gateway: AgentGateway;
  readonly providerId: string;
  /** Capability grant for agent executions (default: read/write repo + run tests). */
  readonly capabilities?: readonly AgentCapability[];
  /** Whether executions may touch the network (default: false). */
  readonly networkAllowed?: boolean;
  /** Per-execution duration budget in ms (default: 10 minutes). */
  readonly maxDurationMs?: number;
  /** Per-execution tool-call budget (default: 200). */
  readonly maxToolCalls?: number;
  /** Cancellation (the CLI wires SIGINT to this). */
  readonly signal?: AbortSignal;
  /** Progress lines for human output (not used in --json mode). */
  readonly onProgress?: (line: string) => void;
}
