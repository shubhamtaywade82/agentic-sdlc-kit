// packages/contracts/src/routing/routing-choice.ts
//
// The output of `kit routing choose` (issue #48, ADR-0054): one routing decision, read-only. A model is
// named only when an explicit request or the project's policy default names it. `precedence` says which
// rule decided. The suggestion is the table's own choice. It is reported even when it was not applied.

import { z } from 'zod';
import { LearningTaskTypeSchema } from '../learning/learning-event.js';
import { RoutingEffortSchema, RoutingModeSchema, RoutingModelSchema } from './routing-settings.js';

export const ROUTING_CHOICE_SCHEMA_VERSION = 1 as const;

export const ROUTING_PRECEDENCES = ['explicit', 'measured', 'policy-default', 'no-model'] as const;
export const RoutingPrecedenceSchema = z.enum(ROUTING_PRECEDENCES);

/** The table cell a decision was measured against. */
export const RoutingSuggestionSchema = z
  .object({
    taskType: LearningTaskTypeSchema,
    model: RoutingModelSchema,
    effort: RoutingEffortSchema,
    n: z.number().int().nonnegative(),
    successRate: z.number().min(0).max(1),
    interval95: z.object({ low: z.number().min(0).max(1), high: z.number().min(0).max(1) }).strict(),
    medianCostUnits: z.number().nonnegative(),
  })
  .strict();

export const RoutingChoiceSchema = z
  .object({
    schemaVersion: z.literal(ROUTING_CHOICE_SCHEMA_VERSION),
    mode: RoutingModeSchema,
    model: RoutingModelSchema.nullable(),
    effort: RoutingEffortSchema.nullable(),
    precedence: RoutingPrecedenceSchema,
    reason: z.string().min(1),
    suggestion: RoutingSuggestionSchema.nullable(),
  })
  .strict();
export type RoutingChoice = z.infer<typeof RoutingChoiceSchema>;
