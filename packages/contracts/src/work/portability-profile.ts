// packages/contracts/src/work/portability-profile.ts
//
// Universal work orchestration — host/runtime portability (D6-PORTABILITY-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const PortabilityProfileSchema = z.strictObject({
  /** Host or runtime id. */
  hostId: z.string().min(1),
  /** Adapter id. */
  adapter: z.string().min(1),
  /** Supported scenarios. */
  supportedScenarios: z.array(z.string().min(1)).default([]),
  /** Unsupported operations. */
  unsupportedOps: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type PortabilityProfile = z.infer<typeof PortabilityProfileSchema>;

export const PortabilityAssessmentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Host id. */
  hostId: z.string().min(1),
  /** Whether all declared scenarios have passing tests. */
  ok: z.boolean(),
  /** Scenarios without passing tests. */
  missingTests: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type PortabilityAssessment = z.infer<typeof PortabilityAssessmentSchema>;

export const portabilityProfileSchema = PortabilityProfileSchema;
export const portabilityAssessmentSchema = PortabilityAssessmentSchema;
