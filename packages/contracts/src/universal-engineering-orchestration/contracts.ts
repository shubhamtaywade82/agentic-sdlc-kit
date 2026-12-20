import { z } from 'zod';

export const WorkIdSchema = z.string().regex(/^WORK-[0-9]{3,}$/);
export type WorkId = z.infer<typeof WorkIdSchema>;

export const OutcomeStatusSchema = z.enum([
  'passed',
  'failed',
  'inconclusive',
  'not_run',
  'not_applicable',
]);
export type OutcomeStatus = z.infer<typeof OutcomeStatusSchema>;

export const UeoRepositorySnapshotSchema = z.object({
  repository: z.string().min(1),
  commitSha: z.string().min(1),
  dirtyEntries: z.number().int().nonnegative(),
});
export type UeoRepositorySnapshot = z.infer<typeof UeoRepositorySnapshotSchema>;

export const WorkRequestSchema = z.object({
  workId: WorkIdSchema,
  intentSummary: z.string().min(1),
  repositories: z.array(z.string().min(1)).min(1),
});
export type WorkRequest = z.infer<typeof WorkRequestSchema>;

export const EvidenceRecordSchema = z.object({
  evidenceId: z.string().min(1),
  kind: z.string().min(1),
  source: z.string().min(1),
  hash: z.string().optional(),
});
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;

export const WorkProjectionSchema = z.object({
  workId: WorkIdSchema,
  state: z.enum(['proposed', 'in_progress', 'completed', 'partial', 'failed']),
  evidence: z.array(EvidenceRecordSchema).default([]),
  outcome: OutcomeStatusSchema,
});
export type WorkProjection = z.infer<typeof WorkProjectionSchema>;
