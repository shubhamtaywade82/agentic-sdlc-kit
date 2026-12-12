// packages/core/src/autonomy/policy.strictness.test.ts
//
// SPEC §12.5 — strictness modes. Advisory lets a human authorize what
// the downgradable rules denied; the fail-closed rules (POL-08/09/10)
// are NEVER downgradable. Enforced applies rules as written. Lockdown
// denies every R3+ operation regardless of approvals. Every verdict is
// recorded (§12.5, last clause).

import { describe, expect, it } from 'vitest';
import type { AutonomyContext, AutonomyDecision } from '@agentic-sdlc-kit/contracts';
import { decideOperation } from './decide.js';

function ctx(over: Partial<AutonomyContext> = {}): AutonomyContext {
  return { strictness: 'enforced', ceiling: 'R4', ...over };
}

function verdictOf(decision: AutonomyDecision): AutonomyDecision['verdict'] {
  expect(decision.auditLine).toBeTruthy();
  return decision.verdict;
}

describe('advisory (§12.5)', () => {
  it('downgrades a downgradable DENY to ASK when risk is within the ceiling', () => {
    const d = decideOperation(
      { kind: 'push', forcePushToProtectedBranch: true },
      ctx({ strictness: 'advisory', ceiling: 'R3' }),
    );
    expect(verdictOf(d)).toBe('ASK');
    expect(d.ruleIds).toContain('POL-01');
  });

  it('downgrades POL-02 at R1, POL-06 at R3, and POL-11 at R2', () => {
    const write = decideOperation(
      { kind: 'write', withinContractPaths: false },
      ctx({ strictness: 'advisory', ceiling: 'R1' }),
    );
    expect(verdictOf(write)).toBe('ASK');

    const release = decideOperation(
      { kind: 'release', evidenceFresh: false },
      ctx({ strictness: 'advisory', ceiling: 'R3' }),
    );
    expect(verdictOf(release)).toBe('ASK');

    const plan = decideOperation(
      { kind: 'plan-advance', approvalRecorded: false },
      ctx({ strictness: 'advisory', ceiling: 'R2' }),
    );
    expect(verdictOf(plan)).toBe('ASK');
  });

  it('NEVER downgrades POL-08 (guard failure)', () => {
    const d = decideOperation(
      { kind: 'write', withinContractPaths: true, guardFailed: true },
      ctx({ strictness: 'advisory', ceiling: 'R4' }),
    );
    expect(verdictOf(d)).toBe('DENY');
    expect(d.ruleIds).toContain('POL-08');
  });

  it('NEVER downgrades POL-10 (missing policy result)', () => {
    const d = decideOperation(
      { kind: 'teleport' } as never,
      ctx({ strictness: 'advisory', ceiling: 'R4' }),
    );
    expect(verdictOf(d)).toBe('DENY');
    expect(d.ruleIds).toContain('POL-10');
  });

  it('NEVER downgrades POL-09 (above the ceiling there is nothing to authorize)', () => {
    const d = decideOperation(
      { kind: 'dependency-change' },
      ctx({ strictness: 'advisory', ceiling: 'R1' }),
    );
    expect(verdictOf(d)).toBe('DENY');
    expect(d.ruleIds).toContain('POL-09');
  });

  it('keeps an ASK as ASK and an ALLOW as ALLOW', () => {
    const ask = decideOperation(
      { kind: 'dependency-change', privilegedMutation: true },
      ctx({ strictness: 'advisory', ceiling: 'R2' }),
    );
    expect(verdictOf(ask)).toBe('ASK');

    const allow = decideOperation(
      { kind: 'write', withinContractPaths: true },
      ctx({ strictness: 'advisory', ceiling: 'R1' }),
    );
    expect(verdictOf(allow)).toBe('ALLOW');
  });
});

describe('enforced (default, §12.5)', () => {
  it('applies the rules exactly as written', () => {
    const d = decideOperation(
      { kind: 'push', forcePushToProtectedBranch: true },
      ctx({ strictness: 'enforced', ceiling: 'R3' }),
    );
    expect(verdictOf(d)).toBe('DENY');
  });
});

describe('lockdown (§12.5)', () => {
  it('denies every R3+ operation regardless of approvals', () => {
    const d = decideOperation(
      { kind: 'push', approvalRecorded: true },
      ctx({ strictness: 'lockdown', ceiling: 'R3' }),
    );
    expect(verdictOf(d)).toBe('DENY');
  });

  it('lets R0–R2 follow the rules', () => {
    const ask = decideOperation(
      { kind: 'dependency-change', privilegedMutation: true },
      ctx({ strictness: 'lockdown', ceiling: 'R2' }),
    );
    expect(verdictOf(ask)).toBe('ASK');

    const allow = decideOperation(
      { kind: 'read' },
      ctx({ strictness: 'lockdown', ceiling: 'R0' }),
    );
    expect(verdictOf(allow)).toBe('ALLOW');
  });
});

describe('audit (§12.2)', () => {
  it('records every verdict with its rule ids', () => {
    const cases: readonly AutonomyDecision[] = [
      decideOperation({ kind: 'read' }, ctx()),
      decideOperation({ kind: 'http-request', hostAllowlisted: false }, ctx()),
      decideOperation({ kind: 'write', withinContractPaths: false }, ctx()),
    ];
    for (const d of cases) {
      expect(d.auditLine.length).toBeGreaterThan(0);
      expect(d.auditLine).toMatch(/^verdict=(ALLOW|ASK|DENY) risk=R[0-4] rules=/);
    }
    expect(cases[2]?.auditLine).toContain('POL-02');
  });
});
