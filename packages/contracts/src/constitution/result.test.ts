// packages/contracts/src/constitution/result.test.ts
import { describe, expect, it } from 'vitest';
import { rollupRuleGate, RuleResultSchema, type RuleResult } from './result.js';

const FP = 'b'.repeat(64);
const violation = { ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: FP, message: 'x' };

function result(overrides: Partial<RuleResult> = {}): RuleResult {
  return { ruleId: 'ARCH-CORE-001', mode: 'blocking', outcome: 'passed', violations: [], baselined: 0, ...overrides };
}

describe('RuleResultSchema', () => {
  it('accepts a passed result with baselined occurrences', () => {
    expect(RuleResultSchema.safeParse(result({ baselined: 3 })).success).toBe(true);
  });

  it('rejects a passed result that lists violations', () => {
    expect(RuleResultSchema.safeParse(result({ violations: [violation] })).success).toBe(false);
  });

  it('rejects a violations outcome with no violations', () => {
    expect(RuleResultSchema.safeParse(result({ outcome: 'violations' })).success).toBe(false);
  });

  it.each(['adapter-unavailable', 'adapter-error', 'timed-out', 'not-evaluated'] as const)(
    'accepts %s with no violations',
    (outcome) => {
      expect(RuleResultSchema.safeParse(result({ outcome, detail: 'why' })).success).toBe(true);
    },
  );

  it('rejects an unknown outcome', () => {
    expect(RuleResultSchema.safeParse(result({ outcome: 'skipped' as never })).success).toBe(false);
  });
});

describe('rollupRuleGate', () => {
  it('is passed for no results and for passing blocking rules', () => {
    expect(rollupRuleGate([])).toBe('passed');
    expect(rollupRuleGate([result()])).toBe('passed');
  });

  it('fails when a blocking rule has new violations', () => {
    expect(rollupRuleGate([result({ outcome: 'violations', violations: [violation] })])).toBe('failed');
  });

  it.each(['adapter-unavailable', 'adapter-error', 'timed-out', 'not-evaluated'] as const)(
    'blocks when a blocking rule is %s (a broken checker is not a pass)',
    (outcome) => {
      expect(rollupRuleGate([result({ outcome })])).toBe('blocked');
    },
  );

  it('violations beat blocked when both occur', () => {
    const results = [
      result({ ruleId: 'A-001', outcome: 'adapter-error' }),
      result({ ruleId: 'B-001', outcome: 'violations', violations: [violation] }),
    ];
    expect(rollupRuleGate(results)).toBe('failed');
  });

  it('never gates on shadow or advisory outcomes', () => {
    const results = [
      result({ mode: 'shadow', outcome: 'violations', violations: [violation] }),
      result({ mode: 'advisory', outcome: 'adapter-unavailable' }),
    ];
    expect(rollupRuleGate(results)).toBe('passed');
  });
});
