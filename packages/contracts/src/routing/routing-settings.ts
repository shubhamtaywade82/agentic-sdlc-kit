// packages/contracts/src/routing/routing-settings.ts
//
// The `routing:` section of .ai-kit/project.yml (issue #48, ADR-0054). Optional. Absent means
// suggest-only with no policy default, so the Kit names no model. A repository file sets the policy,
// so every field is validated here before a decision reads it.

import { z } from 'zod';

export const ROUTING_MODES = ['suggest-only', 'measured'] as const;
export const RoutingModeSchema = z.enum(ROUTING_MODES);

export const ROUTING_EFFORTS = ['low', 'medium', 'high'] as const;
export const RoutingEffortSchema = z.enum(ROUTING_EFFORTS);

/** A model identifier, with the same pattern the recorded observation uses. */
export const RoutingModelSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/, 'model must be an identifier');

export const RoutingSettingsSectionSchema = z
  .object({
    mode: RoutingModeSchema.optional(),
    defaultModel: RoutingModelSchema.optional(),
    defaultEffort: RoutingEffortSchema.optional(),
    costCeilingUnits: z.number().positive().optional(),
    minSamples: z.number().int().min(1).optional(),
  })
  .strict();
export type RoutingSettingsSection = z.infer<typeof RoutingSettingsSectionSchema>;
