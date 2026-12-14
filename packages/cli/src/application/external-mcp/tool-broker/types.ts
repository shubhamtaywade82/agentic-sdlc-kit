import type {
  AgentCapability,
  ExternalExecutionReason,
  ExternalExecutionStatus,
  ExternalMcpApproval,
} from '@agentic-sdlc-kit/contracts';
import type { NormalizedResult } from '../result-normalizer.js';
import type { RegistryLocation } from '../user-registry.js';

export interface ExternalCallRequest {
  readonly serverId: string;
  readonly tool: string;
  readonly args: unknown;
  readonly approval?: ExternalMcpApproval;
  readonly workflowId?: string;
}

export interface CallOptions {
  /** How long to wait for the ledger lock before refusing with `ledger_locked`. */
  readonly ledgerWaitMs?: number;
  /** The user registry location. Defaults to the user's configuration directory. */
  readonly registry?: RegistryLocation;
}

export interface ExternalCallResult {
  readonly executionId: string;
  readonly status: ExternalExecutionStatus;
  readonly reason?: ExternalExecutionReason;
  readonly value?: NormalizedResult;
  /**
   * False when a record could not be written. Status `denied`, reason `record_failed`: the call
   * did not run, and `intended` names the outcome the kit had decided on. Status `success` or
   * `failed` with recorded false: the call ran, and its outcome is not in the ledger. A caller
   * must surface that as a fault, not read it as "nothing happened".
   */
  readonly recorded: boolean;
  readonly intended?: {
    readonly status: ExternalExecutionStatus;
    readonly reason?: ExternalExecutionReason;
  };
}

export interface Attempt {
  readonly executionId: string;
  readonly serverId: string;
  readonly toolName: string;
  readonly workflowId?: string;
  readonly capabilityGranted?: AgentCapability;
  readonly policyHash: string;
  readonly inputHash: string;
  readonly approvalDigest?: string;
}

export interface Outcome {
  readonly status: ExternalExecutionStatus;
  readonly reason?: ExternalExecutionReason;
  readonly value?: NormalizedResult;
  readonly outputHash?: string;
}

export type Admission =
  { admitted: true; attempt: Attempt } | { admitted: false; result: ExternalCallResult };
