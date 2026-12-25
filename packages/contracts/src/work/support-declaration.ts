// packages/contracts/src/work/support-declaration.ts
//
// Universal work orchestration — support promotion (D6-SUPPORT-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const SupportStatusSchema = z.enum(['designed', 'implemented', 'partially-verified', 'preview', 'supported', 'not-advertised']);
export type SupportStatus = z.infer<typeof SupportStatusSchema>;

export const SupportDeclarationSchema = z.strictObject({
  /** Activity or capability name. */
  activity: z.string().min(1),
  /** Exact supported scope. */
  scope: z.string().min(1),
  /** Named owner. */
  owner: z.string().min(1),
  /** Support status. */
  status: SupportStatusSchema,
  /** Current acceptance run references. */
  evidenceRefs: z.array(z.string().min(1)).default([]),
  /** Component revisions. */
  componentRevisions: z.array(z.string().min(1)).default([]),
  /** Known limitations. */
  limitations: z.array(z.string().min(1)).default([]),
  /** Rollback procedure reference. */
  rollback: z.string().min(1).optional(),
});
export type SupportDeclaration = z.infer<typeof SupportDeclarationSchema>;

export const SupportAssessmentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Declarations. */
  declarations: z.array(SupportDeclarationSchema).default([]),
  /** Whether all declarations have sufficient evidence. */
  ok: z.boolean(),
  /** Declarations lacking evidence. */
  insufficient: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type SupportAssessment = z.infer<typeof SupportAssessmentSchema>;

export const supportDeclarationSchema = SupportDeclarationSchema;
export const supportAssessmentSchema = SupportAssessmentSchema;
export const supportStatusSchema = SupportStatusSchema;
