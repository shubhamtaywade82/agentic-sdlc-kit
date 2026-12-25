// packages/contracts/src/work/hardening-check.ts
//
// Universal work orchestration — production-readiness hardening (D6-HARDENING-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const HardeningStatusSchema = z.enum(['pass', 'fail', 'not-run']);
export type HardeningStatus = z.infer<typeof HardeningStatusSchema>;

export const HardeningCheckSchema = z.strictObject({
  /** Check id. */
  id: z.string().min(1),
  /** Category (e.g. sandbox, redaction, recovery). */
  category: z.string().min(1),
  /** Status. */
  status: HardeningStatusSchema,
  /** Evidence reference. */
  evidence: z.string().min(1).optional(),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type HardeningCheck = z.infer<typeof HardeningCheckSchema>;

export const HardeningAssessmentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Checks. */
  checks: z.array(HardeningCheckSchema).default([]),
  /** Whether all run checks pass. */
  ok: z.boolean(),
  /** Failed check ids. */
  failed: z.array(z.string().min(1)).default([]),
  /** Not-run check ids. */
  notRun: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type HardeningAssessment = z.infer<typeof HardeningAssessmentSchema>;

export const hardeningCheckSchema = HardeningCheckSchema;
export const hardeningAssessmentSchema = HardeningAssessmentSchema;
export const hardeningStatusSchema = HardeningStatusSchema;
