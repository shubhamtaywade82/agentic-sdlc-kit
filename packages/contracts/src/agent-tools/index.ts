// packages/contracts/src/agent-tools/index.ts
//
// Typed tool surface for an agent host (item 4). A host calls these tools
// instead of shelling out. Each input schema is strict: an unrecognized key is
// an error, so no tool can carry a command. A phase runs only the verification
// command the plan declares for its task.

import { z } from 'zod';
import { CODE_INTELLIGENCE_TOOL_NAMES } from './code-intelligence.js';
import { REVIEW_TOOL_NAMES } from './review.js';
import { ECOSYSTEM_TOOL_NAMES } from './ecosystem.js';
import { WORK_TOOL_NAMES } from './work.js';

export * from './code-intelligence.js';
export * from './review.js';
export * from './ecosystem.js';
export * from './work.js';

export const AGENT_TOOL_NAMES = [
  'kit_next',
  'kit_phase',
  'kit_status',
  'kit_workflow',
  'kit_rules_resolve',
  'kit_rules_evaluate',
  'kit_project_context',
  'kit_rules_explain',
  'kit_adr_search',
  'kit_patterns_search',
  'kit_verification_status',
  'kit_learning_record',
  'kit_elicit',
  'kit_accept_changes',
  'kit_approve_red_exception',
  'kit_review_waive',
  ...CODE_INTELLIGENCE_TOOL_NAMES,
  ...REVIEW_TOOL_NAMES,
  ...ECOSYSTEM_TOOL_NAMES,
  ...WORK_TOOL_NAMES,
] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export const KitNextInputSchema = z.object({ featureId: z.string().min(1) }).strict();
export type KitNextInput = z.infer<typeof KitNextInputSchema>;

export const KitPhaseInputSchema = z
  .object({
    featureId: z.string().min(1),
    taskId: z.string().min(1),
    phase: z.enum(['red', 'green', 'refactor', 'baseline']),
  })
  .strict();
export type KitPhaseInput = z.infer<typeof KitPhaseInputSchema>;

export const KitStatusInputSchema = z.object({ featureId: z.string().min(1) }).strict();
export type KitStatusInput = z.infer<typeof KitStatusInputSchema>;

// Read-only engineering-constitution tools (ADR-0023). Neither tool writes
// state or accepts a command. `stacks` defaults to the project profile.
const RepoFileSchema = z.string().min(1).max(1024);

export const KitRulesResolveInputSchema = z
  .object({
    files: z.array(RepoFileSchema).min(1),
    stacks: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type KitRulesResolveInput = z.infer<typeof KitRulesResolveInputSchema>;

export const KitRulesEvaluateInputSchema = z
  .object({
    files: z.array(RepoFileSchema).optional(),
    stacks: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type KitRulesEvaluateInput = z.infer<typeof KitRulesEvaluateInputSchema>;

// Read-only context tools (platform roadmap Phase 3). None writes state, runs a
// command, or accepts a path outside the repository.
export const KitProjectContextInputSchema = z
  .object({
    files: z.array(RepoFileSchema).optional(),
    stacks: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type KitProjectContextInput = z.infer<typeof KitProjectContextInputSchema>;

export const KitRulesExplainInputSchema = z
  .object({ ruleId: z.string().regex(/^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*-\d{3}$/, 'rule id') })
  .strict();
export type KitRulesExplainInput = z.infer<typeof KitRulesExplainInputSchema>;

export const KitSearchInputSchema = z.object({ query: z.string().max(200).optional() }).strict();
export type KitSearchInput = z.infer<typeof KitSearchInputSchema>;

export const KitVerificationStatusInputSchema = z.object({}).strict();

// Submits one privacy-safe learning event. The strict learning event schema refuses free text.
export { LearningEventSchema as KitLearningRecordInputSchema } from '../learning/learning-event.js';

export const KitElicitInputSchema = z.object({ featureId: z.string().min(1) }).strict();
export type KitElicitInput = z.infer<typeof KitElicitInputSchema>;

export const KitAcceptChangesInputSchema = z.object({ featureId: z.string().min(1) }).strict();
export type KitAcceptChangesInput = z.infer<typeof KitAcceptChangesInputSchema>;

export const KitApproveRedExceptionInputSchema = z
  .object({
    featureId: z.string().min(1),
    taskId: z.string().min(1),
  })
  .strict();
export type KitApproveRedExceptionInput = z.infer<typeof KitApproveRedExceptionInputSchema>;

export const KitReviewWaiveInputSchema = z
  .object({
    runId: z.string().min(1),
    findingId: z.string().min(1),
  })
  .strict();
export type KitReviewWaiveInput = z.infer<typeof KitReviewWaiveInputSchema>;

export const KitWorkflowInputSchema = z
  .object({
    featureId: z.string().min(1),
    operation: z.enum(['start', 'advance', 'status', 'finalize']),
  })
  .strict();
export type KitWorkflowInput = z.infer<typeof KitWorkflowInputSchema>;
