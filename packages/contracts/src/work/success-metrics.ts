// packages/contracts/src/work/success-metrics.ts
//
// Universal work orchestration — success metrics (ADR-0053 §12).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;
const identifier = z.string().min(1);
const timestamp = z.string().min(1);

export const DoraMetricsSchema = z.strictObject({
  changeLeadTimeMs: z.number().min(0).optional(),
  deploymentFrequency: z.number().min(0).optional(),
  failedDeploymentRecoveryTimeMs: z.number().min(0).optional(),
  changeFailRate: z.number().min(0).max(1).optional(),
  deploymentReworkRate: z.number().min(0).max(1).optional(),
});
export type DoraMetrics = z.infer<typeof DoraMetricsSchema>;

export const PlatformMetricsSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  intentRoutingAccuracy: z.number().min(0).max(1).default(0),
  capabilityRoutingAccuracy: z.number().min(0).max(1).default(0),
  timeToFirstUsefulResultMs: z.number().min(0).default(0),
  unnecessaryBlockingRate: z.number().min(0).max(1).default(0),
  verificationReliability: z.number().min(0).max(1).default(0),
  regressionEscapeRate: z.number().min(0).max(1).default(0),
  contextEfficiency: z.number().min(0).max(1).default(0),
  recoverySuccessRate: z.number().min(0).max(1).default(0),
  crossRepoCompletionRate: z.number().min(0).max(1).default(0),
  developerAcceptanceRate: z.number().min(0).max(1).default(0),
  dora: DoraMetricsSchema.optional(),
  measuredAt: timestamp,
});
export type PlatformMetrics = z.infer<typeof PlatformMetricsSchema>;

export const MetricObservationSchema = z.strictObject({
  id: identifier,
  metric: z.string().min(1),
  value: z.number(),
  unit: z.string().min(1),
  observedAt: timestamp,
  context: z.record(z.string(), z.string()).default({}),
});
export type MetricObservation = z.infer<typeof MetricObservationSchema>;

export const platformMetricsSchema = PlatformMetricsSchema;
export const doraMetricsSchema = DoraMetricsSchema;
export const metricObservationSchema = MetricObservationSchema;
