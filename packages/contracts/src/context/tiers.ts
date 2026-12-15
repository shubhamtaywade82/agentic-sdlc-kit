// Context tiers + budgets (SPEC §11.1, T4.2).
//
// Progressive retrieval: tier 1 is the small stable cached prefix
// (~1.2k tokens), tier 2 adds task architecture (~3.8k cumulative),
// tier 3 adds relevant source (~12.5k cumulative), and tier 4 (detailed
// logs/historical evidence) is on demand only — never by default.

import { z } from 'zod';

export const ContextTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type ContextTier = z.infer<typeof ContextTierSchema>;

/** Cumulative token budgets per tier (§11.1). Tier 4 has none: on demand only. */
export const TIER_CUMULATIVE_BUDGETS: Readonly<Record<ContextTier, number | null>> = {
  1: 1200,
  2: 3800,
  3: 12500,
  4: null,
};
