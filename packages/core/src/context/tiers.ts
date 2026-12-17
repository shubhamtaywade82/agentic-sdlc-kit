import { TIER_CUMULATIVE_BUDGETS, type ContextTier } from '@agentic-sdlc-kit/contracts';

export interface TieredItem {
  readonly tier: ContextTier;
  readonly tokens: number;
  /** Tier 4 only: the item was explicitly requested on demand. */
  readonly onDemand?: boolean;
}

export interface TierBudgetReport {
  readonly ok: boolean;
  readonly cumulativeByTier: Readonly<Record<ContextTier, number>>;
  /** Tier-1 tokens: the stable prefix kept cached across tasks. */
  readonly cachedPrefixTokens: number;
  readonly violations: readonly string[];
}

const TIERS: readonly ContextTier[] = [1, 2, 3, 4];

/**
 * Enforces §11.1 tier budgets over a task context's items. Cumulative
 * tokens per tier must fit the tier budget; tier 4 (logs/history) is
 * on demand only, so any tier-4 item without `onDemand` violates.
 * Tier-1 tokens are the stable prefix kept cached across tasks.
 */
export function checkTierBudgets(items: readonly TieredItem[]): TierBudgetReport {
  const perTier: Record<ContextTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const violations: string[] = [];
  for (const item of items) {
    if (!TIERS.includes(item.tier)) {
      violations.push(`invalid tier ${item.tier}`);
      continue;
    }
    if (!Number.isFinite(item.tokens) || item.tokens < 0) {
      violations.push(`tier ${item.tier}: invalid token count ${item.tokens}`);
      continue;
    }
    perTier[item.tier] += item.tokens;
    if (item.tier === 4 && item.onDemand !== true) {
      violations.push('tier 4 is on demand only, never by default');
    }
  }
  const cumulative: Record<ContextTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let running = 0;
  for (const tier of TIERS) {
    running += perTier[tier];
    cumulative[tier] = running;
  }
  for (const tier of TIERS) {
    const budget = TIER_CUMULATIVE_BUDGETS[tier];
    if (budget !== null && cumulative[tier] > budget) {
      violations.push(`tier ${tier} cumulative ${cumulative[tier]} exceeds budget ${budget}`);
    }
  }
  return {
    ok: violations.length === 0,
    cumulativeByTier: cumulative,
    cachedPrefixTokens: cumulative[1],
    violations,
  };
}
