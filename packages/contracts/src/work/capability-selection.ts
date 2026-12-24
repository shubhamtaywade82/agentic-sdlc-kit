// packages/contracts/src/work/capability-selection.ts
//
// Universal work orchestration — granular capability selection (D5-SKP-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const CapabilitySelectionSchema = z.strictObject({
  /** Component id. */
  componentId: z.string().min(1),
  /** Selected capability ids. */
  selected: z.array(z.string().min(1)).default([]),
  /** Excluded capability ids. */
  excluded: z.array(z.string().min(1)).default([]),
  /** Rationale. */
  rationale: z.string().min(1),
  /** Whether persona packs were treated as advisory only. */
  personaAdvisory: z.boolean().default(true),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type CapabilitySelection = z.infer<typeof CapabilitySelectionSchema>;

export const CapabilitySelectionSetSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Per-component selections. */
  selections: z.array(CapabilitySelectionSchema).default([]),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type CapabilitySelectionSet = z.infer<typeof CapabilitySelectionSetSchema>;

export const capabilitySelectionSchema = CapabilitySelectionSchema;
export const capabilitySelectionSetSchema = CapabilitySelectionSetSchema;
