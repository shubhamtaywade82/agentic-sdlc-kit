// packages/contracts/src/work/routing-comparison.ts
//
// Universal work orchestration — routing comparison metrics (D6-ROUTING-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const RoutingMetricsSchema = z.strictObject({
  /** Candidate recall (0..1). */
  recall: z.number().min(0).max(1),
  /** Selection quality (0..1). */
  selectionQuality: z.number().min(0).max(1),
  /** Number of prohibited selections (must be 0 for pass). */
  prohibitedSelections: z.number().int().min(0),
  /** Context size (tokens or chars). */
  contextSize: z.number().int().min(0),
  /** Latency in ms. */
  latencyMs: z.number().min(0),
});
export type RoutingMetrics = z.infer<typeof RoutingMetricsSchema>;

export const RoutingComparisonSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Baseline router id. */
  baseline: z.string().min(1),
  /** Candidate router id. */
  candidate: z.string().min(1),
  /** Baseline metrics. */
  baselineMetrics: RoutingMetricsSchema,
  /** Candidate metrics. */
  candidateMetrics: RoutingMetricsSchema,
  /** Whether the candidate passes the comparison gate. */
  candidatePasses: z.boolean(),
  /** Reasons for failure, if any. */
  reasons: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type RoutingComparison = z.infer<typeof RoutingComparisonSchema>;

export const routingMetricsSchema = RoutingMetricsSchema;
export const routingComparisonSchema = RoutingComparisonSchema;
