// packages/cli/src/application/external-mcp/tool-policy.ts
//
// Decides whether one call may run. Pure: no I/O and no process. The project's grant is
// the only authority. A server's own annotations (readOnlyHint, destructiveHint) are not
// read here at all, because they are the server's claim about itself. A tool the project
// did not grant is denied, not asked about. A capability that changes state needs an
// approval that names this server and this tool (ADR-0020).

import type {
  AgentCapability,
  ExternalExecutionReason,
  ExternalMcpApproval,
  ExternalMcpServer,
} from '@agentic-sdlc-kit/contracts';

export const APPROVAL_REQUIRED: readonly AgentCapability[] = [
  'repository.write',
  'git.write',
  'external.approval',
];

export type PolicyVerdict =
  | { verdict: 'allow'; capability: AgentCapability }
  | { verdict: 'needs_approval'; capability: AgentCapability }
  | { verdict: 'deny'; reason: ExternalExecutionReason; capability?: AgentCapability };

export function decideToolCall(
  server: ExternalMcpServer,
  tool: string,
  approval?: ExternalMcpApproval,
): PolicyVerdict {
  if (!server.enabled) return { verdict: 'deny', reason: 'server_disabled' };
  const grant = server.tools.find((t) => t.name === tool);
  if (grant === undefined) return { verdict: 'deny', reason: 'not_granted' };
  if (!APPROVAL_REQUIRED.includes(grant.capability))
    return { verdict: 'allow', capability: grant.capability };
  const approved =
    approval !== undefined && approval.serverId === server.id && approval.tool === tool;
  return approved
    ? { verdict: 'allow', capability: grant.capability }
    : { verdict: 'needs_approval', capability: grant.capability };
}
