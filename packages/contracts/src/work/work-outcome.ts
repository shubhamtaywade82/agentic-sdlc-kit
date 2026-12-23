// packages/contracts/src/work/work-outcome.ts
//
// Non-governed work outcome (ADR-0058).
//
// WorkOutcome records the result of one non-governed work request. Governed
// kinds (feature, fix) never record one: KitCompletionVerdict governs them.

import { z } from 'zod';
import { EvidenceRecordSchema } from './evidence-envelope.js';
import { WorkKindSchema, WorkMaturitySchema, VerificationProfileSchema } from './vocabulary.js';
import type { WORK_PROGRESS_STATUSES } from './work-context.js';

/** Outcome statuses, a subset of the WorkProgress statuses. */
export const WORK_OUTCOME_STATUSES = [
  'completed',
  'partially-completed',
  'failed',
  'abandoned',
] as const satisfies readonly (typeof WORK_PROGRESS_STATUSES)[number][];

/** Schema for a non-governed work outcome status. */
export const WorkOutcomeStatusSchema = z.enum(WORK_OUTCOME_STATUSES);
export type WorkOutcomeStatus = z.infer<typeof WorkOutcomeStatusSchema>;

// requestId names the outcome file (state/work-outcomes/<requestId>.json), so it must be one path segment.
const RequestIdSchema = z
  .string()
  .regex(/^[^/\\\0]+$/)
  .refine((id) => id !== '.' && id !== '..', 'requestId must be a single path segment');

/** Recorded result of one non-governed work request. */
export const WorkOutcomeSchema = z.strictObject({
  schemaVersion: z.literal(1),
  requestId: RequestIdSchema,
  kind: WorkKindSchema,
  status: WorkOutcomeStatusSchema,
  maturity: WorkMaturitySchema,
  verification: VerificationProfileSchema,
  evidence: z.array(EvidenceRecordSchema),
  limitations: z.array(z.string().min(1)),
  recordedAt: z.string().datetime(),
});
export type WorkOutcome = z.infer<typeof WorkOutcomeSchema>;
