import { AgentResultSchema, type AgentResult } from '@agentic-sdlc-kit/contracts';

export type IngestResult =
  | { accepted: true; result: AgentResult; nodeDone: false; needsVerification: boolean }
  | { accepted: false; reason: string };

/**
 * Ingests one structured agent result (§15.3, T3.4). A `completed` status
 * is a claim, not completion: `nodeDone` stays false and verification is
 * required before the workflow may transition the node (ADR-0018).
 */
export function ingestAgentResult(payload: unknown): IngestResult {
  const parsed = AgentResultSchema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first !== undefined && first.path.length > 0 ? first.path.join('.') : '(root)';
    return { accepted: false, reason: `${where}: ${first?.message ?? 'invalid agent result'}` };
  }
  return {
    accepted: true,
    result: parsed.data,
    nodeDone: false,
    needsVerification: parsed.data.status === 'completed',
  };
}
