// packages/contracts/src/work/compatibility-validation.ts
//
// Universal work orchestration — compatibility validation (D7, first candidate).

import { z } from 'zod';
import { ContractRelationshipSchema } from './contract-relationship.js';

const SCHEMA_VERSION = 1 as const;

export const CompatibilityResultSchema = z.enum(['compatible', 'incompatible', 'inconclusive', 'unsupported']);
export type CompatibilityResult = z.infer<typeof CompatibilityResultSchema>;

export const CompatibilityValidationSchema = z.strictObject({
  /** Source component id. */
  sourceComponent: z.string().min(1),
  /** Target component id. */
  targetComponent: z.string().min(1),
  /** Contract relationship under validation. */
  relationship: ContractRelationshipSchema,
  /** Validation result. */
  result: CompatibilityResultSchema,
  /** Violations found. */
  violations: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type CompatibilityValidation = z.infer<typeof CompatibilityValidationSchema>;

export const CompatibilityValidationSetSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Validations. */
  validations: z.array(CompatibilityValidationSchema).default([]),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type CompatibilityValidationSet = z.infer<typeof CompatibilityValidationSetSchema>;

export const compatibilityResultSchema = CompatibilityResultSchema;
export const compatibilityValidationSchema = CompatibilityValidationSchema;
export const compatibilityValidationSetSchema = CompatibilityValidationSetSchema;
