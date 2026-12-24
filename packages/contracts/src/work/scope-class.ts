// packages/contracts/src/work/scope-class.ts
//
// Universal work orchestration — evidence-based scope classes (D5-CAT-03).
//
// Components are classified as candidate, supported, affected, excluded, or
// unknown based on evidence. Incomplete discovery never yields a complete-
// impact claim.

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const ScopeClassSchema = z.enum(['candidate', 'supported', 'affected', 'excluded', 'unknown']);
export type ScopeClass = z.infer<typeof ScopeClassSchema>;

export const ScopeEntrySchema = z.strictObject({
  /** Component id. */
  componentId: z.string().min(1),
  /** Evidence-based scope class. */
  scopeClass: ScopeClassSchema,
  /** Rationale for the classification. */
  rationale: z.string().min(1),
  /** Limitations encountered. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ScopeEntry = z.infer<typeof ScopeEntrySchema>;

export const ScopeAssessmentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Per-component scope entries. */
  entries: z.array(ScopeEntrySchema).default([]),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ScopeAssessment = z.infer<typeof ScopeAssessmentSchema>;

export const scopeClassSchema = ScopeClassSchema;
export const scopeEntrySchema = ScopeEntrySchema;
export const scopeAssessmentSchema = ScopeAssessmentSchema;
