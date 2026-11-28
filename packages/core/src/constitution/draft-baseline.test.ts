import { describe, expect, it } from 'vitest';
import type { RuleResult } from '@agentic-sdlc-kit/contracts';
import { draftBaselineEntries } from './baseline-draft.js';

const FP = 'e'.repeat(64);
const v = (path: string, line: number) => ({ ruleId: 'ARCH-CORE-001', path, line, fingerprint: FP, message: 'm' });
const result = (violations: RuleResult['violations']): RuleResult => ({
  ruleId: 'ARCH-CORE-001',
  mode: 'blocking',
  outcome: violations.length ? 'violations' : 'passed',
  violations,
  baselined: 0,
});

describe('draftBaselineEntries', () => {
  it('counts identical violations in one file as one entry with count', () => {
    const out = draftBaselineEntries([result([v('a.ts', 1), v('a.ts', 5)])]);
    expect(out).toEqual([{ ruleId: 'ARCH-CORE-001', path: 'a.ts', fingerprint: FP, count: 2 }]);
  });

  it('keeps separate entries per file and sorts deterministically', () => {
    const out = draftBaselineEntries([result([v('b.ts', 1), v('a.ts', 1)])]);
    expect(out.map((e) => e.path)).toEqual(['a.ts', 'b.ts']);
  });

  it('returns nothing when there are no violations', () => {
    expect(draftBaselineEntries([result([])])).toEqual([]);
  });
});
