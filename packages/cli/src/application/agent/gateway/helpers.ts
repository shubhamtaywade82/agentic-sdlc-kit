// packages/cli/src/application/agent/gateway/helpers.ts
//
// Small pure helpers shared by the gateway's start, settlement and finalise
// paths. No I/O, no clock.

import type { AgentExecutionResult } from '@agentic-sdlc-kit/contracts';
import type { EventAuditNote, StoredAgentExecution } from '../execution-store.js';

export function isTerminal(status: StoredAgentExecution['status']): boolean {
  return (
    status === 'completed' ||
    status === 'failed' ||
    status === 'cancelled' ||
    status === 'timed_out' ||
    status === 'interrupted' ||
    status === 'needs_approval'
  );
}

export function withAudit(execution: StoredAgentExecution, note: EventAuditNote): StoredAgentExecution {
  return { ...execution, eventAudit: [...execution.eventAudit, note] };
}

export function formatIssues(
  issues: ReadonlyArray<{ path: (string | number | symbol)[]; message: string }>,
): string {
  return issues.map((i) => `${i.path.map(String).join('.')}: ${i.message}`).join('; ');
}

/**
 * Scrub the resume credential from a result before it reaches disk. The
 * token lives in memory only (the gateway's resumeTokens map); the persisted
 * execution record keeps the session id — which is not a credential — but
 * never the token. First exercised for real by the PR4 claude-code provider,
 * whose results carry session tokens by contract.
 */
export function scrubResultForDisk(result: AgentExecutionResult): AgentExecutionResult {
  if (!result.session?.resumeToken) return result;
  return { ...result, session: { sessionId: result.session.sessionId } };
}
