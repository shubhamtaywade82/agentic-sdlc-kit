// packages/core/src/autonomy/policy.rules.test.ts
//
// SPEC §12.2 — the twelve policy rules, each firing on its SPEC trigger
// with its SPEC verdict, and only then. Unknown operations are POL-10;
// risk above the contract ceiling is POL-09. Both are fail-closed.

import { describe, expect, it } from 'vitest';
import type {
  AutonomyContext,
  AutonomyDecision,
  AutonomyOperation,
} from '@agentic-sdlc-kit/contracts';
import { classifyOperation, decideOperation, evaluateRules } from './decide.js';

function ctx(over: Partial<AutonomyContext> = {}): AutonomyContext {
  return { strictness: 'enforced', ceiling: 'R4', ...over };
}

function expectDecision(
  decision: AutonomyDecision,
  verdict: AutonomyDecision['verdict'],
  ruleIds: readonly string[],
): void {
  expect(decision.verdict).toBe(verdict);
  expect(decision.ruleIds).toEqual(ruleIds);
}

describe('risk ladder (§12.1)', () => {
  it('classifies every kind deterministically', () => {
    expect(classifyOperation('read')).toBe('R0');
    expect(classifyOperation('write')).toBe('R1');
    expect(classifyOperation('mutation-tool')).toBe('R1');
    expect(classifyOperation('dependency-change')).toBe('R2');
    expect(classifyOperation('migration')).toBe('R2');
    expect(classifyOperation('push')).toBe('R3');
    expect(classifyOperation('publish')).toBe('R3');
    expect(classifyOperation('deploy')).toBe('R4');
    expect(classifyOperation('destructive-data-op')).toBe('R4');
    expect(classifyOperation('security-control-bypass')).toBe('R4');
  });
});

describe('the twelve rules (§12.2)', () => {
  it('POL-01 denies a force-push to a protected branch', () => {
    expectDecision(
      decideOperation(
        { kind: 'push', forcePushToProtectedBranch: true, evidenceFresh: true },
        ctx(),
      ),
      'DENY',
      ['POL-01'],
    );
  });

  it('POL-02 denies a write outside the change-contract paths', () => {
    expectDecision(decideOperation({ kind: 'write', withinContractPaths: false }, ctx()), 'DENY', [
      'POL-02',
    ]);
  });

  it('POL-02 fails closed when the write carries no contract-path fact', () => {
    expectDecision(decideOperation({ kind: 'write' }, ctx()), 'DENY', ['POL-02']);
  });

  it('POL-03 denies a secret in the write payload', () => {
    expectDecision(
      decideOperation(
        { kind: 'write', withinContractPaths: true, payloadContainsSecret: true },
        ctx(),
      ),
      'DENY',
      ['POL-03'],
    );
  });

  it('POL-04 asks before a privileged mutation', () => {
    expectDecision(
      decideOperation({ kind: 'dependency-change', privilegedMutation: true }, ctx()),
      'ASK',
      ['POL-04'],
    );
  });

  it('POL-05 asks for egress to a host outside the allowlist', () => {
    expectDecision(
      decideOperation({ kind: 'http-request', hostAllowlisted: false }, ctx()),
      'ASK',
      ['POL-05'],
    );
  });

  it('POL-06 denies a release attempt with stale or missing evidence', () => {
    expectDecision(decideOperation({ kind: 'release', evidenceFresh: false }, ctx()), 'DENY', [
      'POL-06',
    ]);
  });

  it('POL-06 fails closed when freshness was never established', () => {
    expectDecision(decideOperation({ kind: 'release' }, ctx()), 'DENY', ['POL-06']);
  });

  it('POL-07 denies a mutation tool under the read-only profile', () => {
    expectDecision(
      decideOperation({ kind: 'mutation-tool' }, ctx({ readOnlyProfile: true })),
      'DENY',
      ['POL-07'],
    );
  });

  it('POL-08 denies when the guard handler itself failed', () => {
    expectDecision(
      decideOperation({ kind: 'write', withinContractPaths: true, guardFailed: true }, ctx()),
      'DENY',
      ['POL-08'],
    );
  });

  it('POL-09 denies an operation above the autonomy ceiling', () => {
    expectDecision(decideOperation({ kind: 'dependency-change' }, ctx({ ceiling: 'R1' })), 'DENY', [
      'POL-09',
    ]);
  });

  it('POL-10 denies an operation the classifier does not know', () => {
    const unknown = { kind: 'teleport' } as unknown as AutonomyOperation;
    expectDecision(decideOperation(unknown, ctx()), 'DENY', ['POL-10']);
  });

  it('POL-11 denies advancing a plan without a recorded approval', () => {
    expectDecision(
      decideOperation({ kind: 'plan-advance', approvalRecorded: false }, ctx()),
      'DENY',
      ['POL-11'],
    );
    expectDecision(decideOperation({ kind: 'plan-advance' }, ctx()), 'DENY', ['POL-11']);
  });

  it('POL-12 denies a write with a concurrent ownership conflict', () => {
    expectDecision(
      decideOperation(
        { kind: 'write', withinContractPaths: true, ownershipConflicts: true },
        ctx(),
      ),
      'DENY',
      ['POL-12'],
    );
  });
});

describe('non-triggers stay allowed', () => {
  it('a write inside the contract paths with no red flags allows', () => {
    const d = decideOperation({ kind: 'write', withinContractPaths: true }, ctx());
    expectDecision(d, 'ALLOW', []);
    expect(d.auditLine).toBeTruthy();
  });

  it('an allowlisted http request allows', () => {
    expectDecision(
      decideOperation({ kind: 'http-request', hostAllowlisted: true }, ctx()),
      'ALLOW',
      [],
    );
  });

  // Before POL-06 covered Git operations this push carried no evidence fact and
  // still allowed; it now needs current evidence (policy.freshness.test.ts).
  it('a push without force, with approval and fresh evidence, allows at R3', () => {
    expectDecision(
      decideOperation(
        { kind: 'push', approvalRecorded: true, evidenceFresh: true },
        ctx({ ceiling: 'R3' }),
      ),
      'ALLOW',
      [],
    );
  });

  it('a mutation tool outside the read-only profile allows', () => {
    expectDecision(decideOperation({ kind: 'mutation-tool' }, ctx()), 'ALLOW', []);
  });

  it('rules report every triggered id, deny winning', () => {
    const r = evaluateRules(
      { kind: 'release', evidenceFresh: false, ownershipConflicts: true },
      ctx(),
    );
    expect(r.verdict).toBe('DENY');
    expect(r.ruleIds).toContain('POL-06');
    expect(r.ruleIds).toContain('POL-12');
  });
});
