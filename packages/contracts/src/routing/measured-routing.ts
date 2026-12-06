// packages/contracts/src/routing/measured-routing.ts
//
// Empirical routing (roadmap Phase 7, issue #48). One observed run, with no free text: a prompt, a
// model reply or a source excerpt cannot be represented. Measured evidence can only refine the
// static M12 policy, never replace an explicit user model.

import { z } from 'zod';
import { LearningTaskTypeSchema } from '../learning/learning-event.js';

export const ROUTING_OBSERVATION_SCHEMA_VERSION = 1 as const;

export const MeasuredRoutingObservationSchema = z
  .object({
    schemaVersion: z.literal(ROUTING_OBSERVATION_SCHEMA_VERSION),
    id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/),
    occurredAt: z.string().datetime(),
    taskType: LearningTaskTypeSchema,
    model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/, 'model must be an identifier'),
    effort: z.enum(['low', 'medium', 'high']),
    verdict: z.enum(['passed', 'failed', 'blocked']),
    tokensIn: z.number().int().nonnegative(),
    tokensOut: z.number().int().nonnegative(),
    costUnits: z.number().nonnegative(),
    latencyMs: z.number().int().nonnegative(),
  })
  .strict();
export type MeasuredRoutingObservation = z.infer<typeof MeasuredRoutingObservationSchema>;

/** The stdout line prefix a bench runner uses to report its own run: `kit-routing-telemetry: {json}`. */
export const ROUTING_TELEMETRY_PREFIX = 'kit-routing-telemetry: ';

/**
 * What a bench runner reports about its run (issue #48): the model it used, the effort, the task type,
 * and its measured usage. A strict subset of the observation, so it cannot carry free text either.
 * Absent or malformed telemetry is no observation: an unmeasured usage is never recorded as zero.
 */
export const RoutingTelemetrySchema = MeasuredRoutingObservationSchema.pick({
  model: true,
  effort: true,
  taskType: true,
  tokensIn: true,
  tokensOut: true,
  costUnits: true,
});
export type RoutingTelemetry = z.infer<typeof RoutingTelemetrySchema>;
