import { describe, expect, it } from 'vitest';
import { TIER_CUMULATIVE_BUDGETS } from '@agentic-sdlc-kit/contracts';
import { checkTierBudgets, type TieredItem } from './tiers.js';

describe('context.tiers (T4.2)', () => {
  it('budgets match SPEC §11.1 cumulative guidance', () => {
    expect(TIER_CUMULATIVE_BUDGETS[1]).toBe(1200);
    expect(TIER_CUMULATIVE_BUDGETS[2]).toBe(3800);
    expect(TIER_CUMULATIVE_BUDGETS[3]).toBe(12500);
    expect(TIER_CUMULATIVE_BUDGETS[4]).toBeNull();
  });

  it('accepts items within cumulative budgets and reports the cached prefix', () => {
    const items: TieredItem[] = [
      { tier: 1, tokens: 1000 },
      { tier: 2, tokens: 2000 },
      { tier: 3, tokens: 5000 },
    ];
    const report = checkTierBudgets(items);
    expect(report.ok).toBe(true);
    expect(report.violations).toEqual([]);
    expect(report.cumulativeByTier[1]).toBe(1000);
    expect(report.cumulativeByTier[3]).toBe(8000);
    expect(report.cachedPrefixTokens).toBe(1000);
  });

  it('flags a tier-1 overflow against the stable-prefix budget', () => {
    const report = checkTierBudgets([{ tier: 1, tokens: 1300 }]);
    expect(report.ok).toBe(false);
    expect(report.violations.join(' ')).toContain('tier 1');
  });

  it('flags cumulative overflow at the tier where it happens', () => {
    const report = checkTierBudgets([
      { tier: 1, tokens: 1200 },
      { tier: 2, tokens: 2700 },
    ]);
    expect(report.ok).toBe(false);
    expect(report.violations.join(' ')).toContain('tier 2');
  });

  it('tier 4 is on demand only, never by default', () => {
    expect(checkTierBudgets([{ tier: 4, tokens: 900 }]).ok).toBe(false);
    expect(checkTierBudgets([{ tier: 4, tokens: 900, onDemand: true }]).ok).toBe(true);
  });

  it('rejects invalid token counts', () => {
    expect(checkTierBudgets([{ tier: 1, tokens: -5 }]).ok).toBe(false);
    expect(checkTierBudgets([{ tier: 2, tokens: Number.NaN }]).ok).toBe(false);
  });

  it('rejects an out-of-range tier instead of miscounting it', () => {
    const report = checkTierBudgets([{ tier: 9 as never, tokens: 10 }]);
    expect(report.ok).toBe(false);
    expect(report.violations.join(' ')).toContain('invalid tier');
  });
});
