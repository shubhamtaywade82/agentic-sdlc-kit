// packages/cli/src/application/agent/orchestrator/policy.ts
//
// The policy snapshot: one grant per run, frozen into every request. The
// snapshot's hash (computePolicyHash) is what the execution record binds to.

import {
  AGENT_POLICY_SNAPSHOT_SCHEMA_VERSION,
  type AgentCapability,
  type AgentPolicySnapshot,
} from '@agentic-sdlc-kit/contracts';
import type { FeatureOrchestrationOptions } from './types.js';

const DEFAULT_CAPABILITIES: readonly AgentCapability[] = [
  'repository.read',
  'repository.write',
  'process.test',
];
const DEFAULT_MAX_DURATION_MS = 600_000;
const DEFAULT_MAX_TOOL_CALLS = 200;

/** Writes are confined to the worktree; approval is required for external actions. */
export function policySnapshotFor(
  opts: FeatureOrchestrationOptions,
  worktreeRoot: string,
): AgentPolicySnapshot {
  return {
    schemaVersion: AGENT_POLICY_SNAPSHOT_SCHEMA_VERSION,
    permissions: {
      capabilities: [...(opts.capabilities ?? DEFAULT_CAPABILITIES)],
      writablePaths: [worktreeRoot],
      networkAllowed: opts.networkAllowed ?? false,
    },
    budget: {
      maxDurationMs: opts.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
      maxToolCalls: opts.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS,
    },
    approvalPolicy: {
      requireApprovalFor: ['external.approval'],
      allowAutonomousExecution: true,
    },
  };
}
