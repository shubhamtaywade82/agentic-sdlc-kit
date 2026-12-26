// packages/contracts/src/verification/sensor-manifest.ts
//
// Deterministic verification input (WP-AIDLC-VERIFY-INPUT-01).
//
// This is a contract for verification INPUT. A sensor result may feed a
// VerificationReport or ScannerRunSummary, but it is never phase evidence,
// completion authority, or a policy decision.

import { z } from 'zod';

export const SENSOR_MANIFEST_SCHEMA_VERSION = 1 as const;

export const SensorKindSchema = z.literal('deterministic');
export type SensorKind = z.infer<typeof SensorKindSchema>;

export const SensorSeveritySchema = z.enum(['advisory', 'blocking']);
export type SensorSeverity = z.infer<typeof SensorSeveritySchema>;

export const SensorFireOnSchema = z.enum(['write', 'gate']);
export type SensorFireOn = z.infer<typeof SensorFireOnSchema>;

export const SensorOutcomeSchema = z.enum([
  'passed',
  'failed',
  'could_not_run',
  'budget_override',
  'tool_unavailable',
]);
export type SensorOutcome = z.infer<typeof SensorOutcomeSchema>;

export const SensorManifestSchema = z
  .strictObject({
    schemaVersion: z.literal(SENSOR_MANIFEST_SCHEMA_VERSION),
    id: z.string().min(1),
    kind: SensorKindSchema,
    command: z.array(z.string().min(1)).min(1),
    defaultSeverity: SensorSeveritySchema,
    description: z.string().min(1),
    fireOn: SensorFireOnSchema.default('write'),
    timeoutSeconds: z.number().int().positive().optional(),
    matches: z.string().min(1).optional(),
    limitations: z.array(z.string().min(1)).default([]),
  });

export type SensorManifest = z.infer<typeof SensorManifestSchema>;

export const sensorManifestSchema = SensorManifestSchema;
export const sensorOutcomeSchema = SensorOutcomeSchema;