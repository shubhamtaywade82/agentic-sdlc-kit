// Structured agent result contract (SPEC §15.3, T3.4).
//
// The payload a delegated agent returns via `$.session.send`. Wire keys are
// snake_case exactly as §15.3 defines them: ingestion validates the payload
// verbatim. `status: "completed"` is a CLAIM — the workflow transitions the
// node to done only after required verification passes.

import { z } from 'zod';

export const AgentResultStatusSchema = z.enum([
  'completed',
  'blocked',
  'failed',
  'cancelled',
]);
export type AgentResultStatus = z.infer<typeof AgentResultStatusSchema>;

export const AgentResultSchema = z.object({
  agent_id: z.string().min(1),
  task_node: z.string().min(1),
  status: AgentResultStatusSchema,
  evidence_refs: z.array(z.string()),
  files_touched: z.array(z.string()),
  blockers: z.array(z.string()),
  deviations: z.array(z.string()).optional(),
});
export type AgentResult = z.infer<typeof AgentResultSchema>;
