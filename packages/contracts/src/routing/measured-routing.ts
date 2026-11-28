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
