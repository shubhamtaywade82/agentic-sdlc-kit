// packages/cli/src/application/agent/providers/claude-code/provider/lifecycle.ts
//
// Pre-spawn gates. Each one decides, before any process exists, whether the
// run may start (approval policy, abort state) or whether a resume may
// proceed (persisted execution, encrypted session record, token check).
// Refusals are honest result values, never throws.

import type { AgentExecutionHandle, AgentExecutionRequest } from '@agentic-sdlc-kit/contracts';
import { loadExecution, type StoredAgentExecution } from '../../../execution-store.js';
import { loadSessionRecord, verifyResumeToken, type StoredSessionRecord } from '../resume-store.js';
import { ExecutionEventStream } from './event-stream.js';
import { directResult, resumeRefusal, settledHandle } from './results.js';

/**
 * Approval policy: when the canonical policy does not allow autonomous
 * execution for a capability that requires approval, the run is blocked
 * before spawning. Autonomous-but-never-silent (ADR-0020 §4).
 */
export function requiresApproval(request: AgentExecutionRequest): boolean {
  return (
    !request.approvalPolicy.allowAutonomousExecution &&
    request.approvalPolicy.requireApprovalFor.some((c) => request.permissions.capabilities.includes(c))
  );
}

export function approvalBlockMessage(request: AgentExecutionRequest): string {
  return (
    `the policy snapshot requires human approval for ` +
    `${request.approvalPolicy.requireApprovalFor.join(', ')} and autonomous execution ` +
    `is disabled — the provider did not start the agent`
  );
}

/** Already-aborted: a cancelled VALUE, never a spawn (mirrors the mock). */
export function abortedBeforeStart(
  request: AgentExecutionRequest,
  stream: ExecutionEventStream,
): Promise<AgentExecutionHandle> {
  return settledHandle(request.executionId, stream, () =>
    directResult(request, 'cancelled', 'claude-code execution cancelled: aborted before start', [
      { code: 'CANCELLED', message: 'execution aborted before start', retryable: false },
    ]),
  );
}

export function approvalBlocked(
  request: AgentExecutionRequest,
  stream: ExecutionEventStream,
): Promise<AgentExecutionHandle> {
  const message = approvalBlockMessage(request);
  stream.emit({ type: 'execution.started' });
  stream.emit({ type: 'execution.completed', status: 'needs_approval' });
  return settledHandle(request.executionId, stream, () =>
    directResult(request, 'needs_approval', message, [
      { code: 'APPROVAL_REQUIRED', message, retryable: false },
    ]),
  );
}

export interface ResumeRefusal {
  readonly policyHash: string;
  readonly message: string;
}

export type ResumeGate =
  | {
      readonly ok: true;
      readonly execution: StoredAgentExecution;
      readonly record: StoredSessionRecord;
    }
  | ({ readonly ok: false } & ResumeRefusal);

/**
 * Resume preconditions, checked in order: the persisted execution, the
 * encrypted session record, then the presented token against that record.
 */
export async function resumeGate(
  projectRoot: string,
  executionId: string,
  resumeToken: string,
): Promise<ResumeGate> {
  const execution = await loadExecution(projectRoot, executionId);
  if (!execution) {
    return {
      ok: false,
      policyHash: 'no-policy',
      message: `no persisted execution '${executionId}' — cannot resume`,
    };
  }
  const record = await loadSessionRecord(projectRoot, executionId);
  if (!record) {
    return {
      ok: false,
      policyHash: execution.policyHash,
      message: `no encrypted session record for '${executionId}' — the execution cannot be resumed cross-process`,
    };
  }
  if (!verifyResumeToken(record, resumeToken)) {
    return {
      ok: false,
      policyHash: execution.policyHash,
      message: 'invalid resume token — refusing to resume',
    };
  }
  return { ok: true, execution, record };
}

/** A resume refusal: a failed result value on a settled handle, no process spawned. */
export function refusedResume(executionId: string, refusal: ResumeRefusal): Promise<AgentExecutionHandle> {
  const stream = new ExecutionEventStream(executionId, refusal.policyHash);
  return settledHandle(executionId, stream, () => resumeRefusal(executionId, refusal.message));
}
