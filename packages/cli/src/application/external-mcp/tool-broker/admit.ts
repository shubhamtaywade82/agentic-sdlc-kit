import {
  ExternalMcpApprovalSchema,
  type ExternalExecutionReason,
  type ExternalExecutionStatus,
  type ExternalMcpApproval,
  type ExternalMcpServer,
} from '@agentic-sdlc-kit/contracts';
import { spentApprovalDigests } from '../execution-recorder.js';
import { decideToolCall } from '../tool-policy.js';
import { record, refuse } from './record.js';
import type { Admission, Attempt, ExternalCallRequest } from './types.js';

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function approvalFor(request: ExternalCallRequest): ExternalMcpApproval | undefined {
  if (request.approval === undefined) return undefined;
  const parsed = ExternalMcpApprovalSchema.safeParse(request.approval);
  return parsed.success ? parsed.data : undefined;
}

/** A refusal: its record is written (or its failure kept), and the call does not run. */
async function refusal(
  projectRoot: string,
  attempt: Attempt,
  status: ExternalExecutionStatus,
  reason: ExternalExecutionReason,
): Promise<Admission> {
  return { admitted: false, result: await refuse(projectRoot, attempt, status, reason) };
}

/** A supplied approval that failed the schema is named as such, not read as none given. */
function needsApprovalReason(
  request: ExternalCallRequest,
  approval: ExternalMcpApproval | undefined,
  gap: ExternalExecutionReason,
): ExternalExecutionReason {
  return request.approval !== undefined && approval === undefined ? 'approval_invalid' : gap;
}

/** The reason the arguments may not be sent, or undefined when they may. */
function argumentRefusal(args: unknown, maxInputBytes: number): ExternalExecutionReason | undefined {
  if (!isPlainObject(args)) return 'input_invalid';
  if (Buffer.byteLength(JSON.stringify(args), 'utf8') > maxInputBytes) return 'input_too_large';
  return undefined;
}

/** Appends the `started` record, which spends the approval. A write failure refuses the call. */
async function startAttempt(projectRoot: string, attempt: Attempt): Promise<Admission> {
  if (await record(projectRoot, attempt, { status: 'started' })) return { admitted: true, attempt };
  return {
    admitted: false,
    result: {
      executionId: attempt.executionId,
      status: 'denied',
      reason: 'record_failed',
      recorded: false,
    },
  };
}

/** Policy, argument checks, and the `started` record. Runs while the ledger lock is held. */
export async function admitLocked(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  base: Attempt,
): Promise<Admission> {
  let spent: Set<string>;
  try {
    spent = await spentApprovalDigests(projectRoot);
  } catch {
    return refusal(projectRoot, base, 'denied', 'record_failed');
  }
  const approval = approvalFor(request);
  const verdict = decideToolCall(server, request.tool, {
    inputHash: base.inputHash,
    approval,
    now: new Date(),
    spentApprovals: spent,
  });
  const granted = { ...base, capabilityGranted: verdict.capability };
  if (verdict.verdict === 'deny') return refusal(projectRoot, granted, 'denied', verdict.reason);
  if (verdict.verdict === 'needs_approval') {
    const reason = needsApprovalReason(request, approval, verdict.gap);
    return refusal(projectRoot, granted, 'needs_approval', reason);
  }
  const argsRefused = argumentRefusal(request.args, server.maxInputBytes);
  if (argsRefused !== undefined) return refusal(projectRoot, granted, 'denied', argsRefused);
  return startAttempt(projectRoot, { ...granted, approvalDigest: verdict.approvalDigest });
}
