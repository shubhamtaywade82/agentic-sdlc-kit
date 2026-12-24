// packages/contracts/src/work/component-outcome.ts
//
// Universal work orchestration — per-component and aggregate outcomes (D5-OUT-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const ComponentOutcomeStatusSchema = z.enum(['completed', 'partial', 'failed', 'unverified']);
export type ComponentOutcomeStatus = z.infer<typeof ComponentOutcomeStatusSchema>;

export const ComponentOutcomeSchema = z.strictObject({
  /** Component id. */
  componentId: z.string().min(1),
  /** Per-component status. */
  status: ComponentOutcomeStatusSchema,
  /** Summary of the outcome. */
  summary: z.string().min(1),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ComponentOutcome = z.infer<typeof ComponentOutcomeSchema>;

export const AggregateOutcomeStatusSchema = z.enum(['completed', 'partial', 'failed']);
export type AggregateOutcomeStatus = z.infer<typeof AggregateOutcomeStatusSchema>;

export const AggregateOutcomeSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Aggregate status. */
  status: AggregateOutcomeStatusSchema,
  /** Per-component outcomes. */
  componentOutcomes: z.array(ComponentOutcomeSchema).default([]),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type AggregateOutcome = z.infer<typeof AggregateOutcomeSchema>;

export const componentOutcomeSchema = ComponentOutcomeSchema;
export const aggregateOutcomeSchema = AggregateOutcomeSchema;
export const componentOutcomeStatusSchema = ComponentOutcomeStatusSchema;
export const aggregateOutcomeStatusSchema = AggregateOutcomeStatusSchema;
