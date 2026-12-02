// packages/cli/src/application/external-mcp/tool-policy.ts
//
// Decides whether one call may run. Pure: no I/O and no process. The project's grant is
// the only authority, and a server's own annotations are never read here. A tool the project
// did not grant is denied, not asked about. A state-changing capability needs an approval
// that names this server and tool, covers exactly these arguments, has not expired, and has
// not already been spent (ADR-0029).

import type {
  AgentCapability,
  ExternalExecutionReason,
  ExternalMcpApproval,
  ExternalMcpServer,
} from '@agentic-sdlc-kit/contracts';
import { digestOf } from './canonical.js';

export const APPROVAL_REQUIRED: readonly AgentCapability[] = [
  'repository.write',
  'git.write',
  'external.approval',
];

export interface PolicyContext {
  /** Digest of this call's canonical arguments. An approval covers exactly one value of it. */
  readonly inputHash: string;
  readonly approval?: ExternalMcpApproval;
  readonly now: Date;
  /** Digests of the approvals already spent by a `started` record in the log. */
  readonly spentApprovals: ReadonlySet<string>;
}

export type ApprovalGap = 'approval_required' | 'approval_expired' | 'approval_reused';

export type PolicyVerdict =
  | { verdict: 'allow'; capability: AgentCapability; approvalDigest?: string }
  | { verdict: 'needs_approval'; capability: AgentCapability; gap: ApprovalGap }
  | { verdict: 'deny'; reason: ExternalExecutionReason; capability?: AgentCapability };

function checkApproval(
  serverId: string,
  tool: string,
  ctx: PolicyContext,
): { gap: ApprovalGap } | { digest: string } {
  const a = ctx.approval;
  if (
    a === undefined ||
    a.serverId !== serverId ||
    a.tool !== tool ||
    a.inputHash !== ctx.inputHash
  ) {
    return { gap: 'approval_required' };
  }
  // A date that does not parse compares false here, so it is treated as expired.
  if (!(Date.parse(a.expiresAt) > ctx.now.getTime())) return { gap: 'approval_expired' };
  const digest = digestOf(a);
  return ctx.spentApprovals.has(digest) ? { gap: 'approval_reused' } : { digest };
}

export function decideToolCall(
  server: ExternalMcpServer,
  tool: string,
  ctx: PolicyContext,
): PolicyVerdict {
  if (!server.enabled) return { verdict: 'deny', reason: 'server_disabled' };
  const grant = server.tools.find((t) => t.name === tool);
  if (grant === undefined) return { verdict: 'deny', reason: 'not_granted' };
  if (!APPROVAL_REQUIRED.includes(grant.capability))
    return { verdict: 'allow', capability: grant.capability };
  const checked = checkApproval(server.id, tool, ctx);
  return 'gap' in checked
    ? { verdict: 'needs_approval', capability: grant.capability, gap: checked.gap }
    : { verdict: 'allow', capability: grant.capability, approvalDigest: checked.digest };
}
