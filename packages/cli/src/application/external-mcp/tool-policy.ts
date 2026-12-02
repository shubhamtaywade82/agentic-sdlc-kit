// packages/cli/src/application/external-mcp/tool-policy.ts
//
// Decides whether one call may run. Pure: no I/O and no process. The project's grant is
// the only authority, and a server's own annotations are never read here. A tool the project
// did not grant is denied, not asked about. A capability that is not known to be read-only
// needs an approval that names this server and tool, covers exactly these arguments, has not
// expired, and has not been spent (ADR-0029).

import type {
  AgentCapability,
  ExternalExecutionReason,
  ExternalMcpApproval,
  ExternalMcpServer,
} from '@agentic-sdlc-kit/contracts';
import { digestOf } from './canonical.js';

/**
 * The only capabilities that run without approval. Everything else is gated, so a value added
 * to the capability enum is gated until someone classifies it here. A test enforces that every
 * enum value is classified. Network access is gated too: a server's network tool can post as
 * easily as it can read, and a grant does not say which. ADR-0020 gives network tools no allowing
 * rule by default, and this follows it.
 */
const WITHOUT_APPROVAL: readonly AgentCapability[] = ['repository.read', 'git.read'];

export function requiresApproval(capability: AgentCapability): boolean {
  return !WITHOUT_APPROVAL.includes(capability);
}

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
  if (!requiresApproval(grant.capability))
    return { verdict: 'allow', capability: grant.capability };
  const checked = checkApproval(server.id, tool, ctx);
  return 'gap' in checked
    ? { verdict: 'needs_approval', capability: grant.capability, gap: checked.gap }
    : { verdict: 'allow', capability: grant.capability, approvalDigest: checked.digest };
}
