// packages/contracts/src/work/recovery-checkpoint.ts
//
// Universal work orchestration — cross-workstream recovery (D5-REC-01).

import { z } from 'zod';
import { RevisionEvidenceSchema } from './repository-catalog.js';

const SCHEMA_VERSION = 1 as const;

export const CheckpointStatusSchema = z.enum(['in-progress', 'completed', 'failed', 'uncertain']);
export type CheckpointStatus = z.infer<typeof CheckpointStatusSchema>;

export const ComponentCheckpointSchema = z.strictObject({
  /** Component id. */
  componentId: z.string().min(1),
  /** Workstream id. */
  workstreamId: z.string().min(1),
  /** Checkpoint status. */
  status: CheckpointStatusSchema,
  /** Revision evidence at checkpoint time. */
  revision: RevisionEvidenceSchema,
  /** Attempt id. */
  attemptId: z.string().min(1),
  /** Effect ids completed at checkpoint. */
  completedEffects: z.array(z.string().min(1)).default([]),
  /** Whether external effects are uncertain. */
  uncertainExternalEffects: z.boolean().default(false),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ComponentCheckpoint = z.infer<typeof ComponentCheckpointSchema>;

export const RecoveryDecisionSchema = z.enum(['resume', 'skip', 'block', 'replan']);
export type RecoveryDecision = z.infer<typeof RecoveryDecisionSchema>;

export const RecoveryEntrySchema = z.strictObject({
  /** Component id. */
  componentId: z.string().min(1),
  /** Recovery decision. */
  decision: RecoveryDecisionSchema,
  /** Reason. */
  reason: z.string().min(1),
});
export type RecoveryEntry = z.infer<typeof RecoveryEntrySchema>;

export const RecoveryPlanSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Per-component recovery entries. */
  entries: z.array(RecoveryEntrySchema).default([]),
  /** Whether a replan is required (new consumer discovered). */
  replanRequired: z.boolean().default(false),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type RecoveryPlan = z.infer<typeof RecoveryPlanSchema>;

export const componentCheckpointSchema = ComponentCheckpointSchema;
export const recoveryPlanSchema = RecoveryPlanSchema;
export const recoveryEntrySchema = RecoveryEntrySchema;
export const checkpointStatusSchema = CheckpointStatusSchema;
export const recoveryDecisionSchema = RecoveryDecisionSchema;
