import { describe, expect, it } from 'vitest';
import type { BaselineEntry, RuleViolation } from '@agentic-sdlc-kit/contracts';
import { applyRatchet } from './ratchet.js';

const FP_A = 'a'.repeat(64);
const FP_B = 'b'.repeat(64);

function v(path: string, line: number, fingerprint = FP_A, ruleId = 'ARCH-CORE-001'): RuleViolation {
  return { ruleId, path, line, fingerprint, message: 'm' };
}

function entry(path: string, count: number, fingerprint = FP_A, ruleId = 'ARCH-CORE-001'): BaselineEntry {
  return { ruleId, path, fingerprint, count };
}

describe('applyRatchet', () => {
  it('treats everything as new when the baseline is empty', () => {
    const out = applyRatchet([v('a.ts', 1), v('a.ts', 2)], []);
    expect(out.newViolations).toHaveLength(2);
    expect(out.baselined).toBe(0);
  });

  it('accepts violations covered by the baseline', () => {
    const out = applyRatchet([v('a.ts', 1)], [entry('a.ts', 1)]);
    expect(out.newViolations).toEqual([]);
    expect(out.baselined).toBe(1);
    expect(out.staleBaselineCount).toBe(0);
  });

  it('flags a new identical copy in an already-baselined file (multiplicity)', () => {
    const out = applyRatchet([v('a.ts', 1), v('a.ts', 9)], [entry('a.ts', 1)]);
    expect(out.baselined).toBe(1);
    expect(out.newViolations.map((x) => x.line)).toEqual([9]);
  });

  it('does not accept a violation in a different file with the same fingerprint', () => {
    const out = applyRatchet([v('b.ts', 1)], [entry('a.ts', 1)]);
    expect(out.newViolations).toHaveLength(1);
  });

  it('does not accept a different fingerprint in the same file', () => {
    const out = applyRatchet([v('a.ts', 1, FP_B)], [entry('a.ts', 1, FP_A)]);
    expect(out.newViolations).toHaveLength(1);
  });

  it('does not accept another rule with the same path and fingerprint', () => {
    const out = applyRatchet([v('a.ts', 1, FP_A, 'ARCH-CLI-001')], [entry('a.ts', 1, FP_A, 'ARCH-CORE-001')]);
    expect(out.newViolations).toHaveLength(1);
  });

  it('reports baseline occurrences that no longer exist as stale', () => {
    const out = applyRatchet([], [entry('a.ts', 2)]);
    expect(out.staleBaselineCount).toBe(2);
    expect(out.newViolations).toEqual([]);
  });

  it('is independent of input order', () => {
    const forward = applyRatchet([v('a.ts', 1), v('a.ts', 9)], [entry('a.ts', 1)]);
    const reverse = applyRatchet([v('a.ts', 9), v('a.ts', 1)], [entry('a.ts', 1)]);
    expect(forward.newViolations.map((x) => x.line)).toEqual(reverse.newViolations.map((x) => x.line));
  });
});
