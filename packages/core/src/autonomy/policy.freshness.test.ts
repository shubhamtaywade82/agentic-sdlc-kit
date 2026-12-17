// packages/core/src/autonomy/policy.freshness.test.ts
//
// SPEC §9.4 / §12.2 POL-06 — evidence freshness gates every operation that
// publishes a change beyond the workspace: commit, push, pull request,
// release and publish. Hosts reduce their check results to one fact,
// evidenceFresh: true only when the current change's mandatory checks passed
// and are current. Failed, stale, missing or unknown results are anything
// else (false, absent, or not a boolean), and the engine fails closed.
//
// Each Git operation keeps its own kind (commit, push, pull-request), so the
// decision and its audit line name the action that was asked for, not a
// stand-in.

import { describe, expect, it } from 'vitest';
import { AUTONOMY_OPERATION_KINDS } from '@agentic-sdlc-kit/contracts';
import type {
  AutonomyContext,
  AutonomyOperation,
  AutonomyOperationKind,
} from '@agentic-sdlc-kit/contracts';
import { classifyOperation, decideOperation } from './decide.js';

const GIT_KINDS = ['commit', 'push', 'pull-request'] as const;
const enforced: AutonomyContext = { strictness: 'enforced', ceiling: 'R4' };
const advisory: AutonomyContext = { strictness: 'advisory', ceiling: 'R4' };
const lockdown: AutonomyContext = { strictness: 'lockdown', ceiling: 'R4' };

function op(kind: string, evidenceFresh?: unknown): AutonomyOperation {
  const base = { kind } as unknown as AutonomyOperation;
  return evidenceFresh === undefined ? base : ({ ...base, evidenceFresh } as AutonomyOperation);
}

describe('Git operations are distinct operation kinds', () => {
  it('the vocabulary names commit and pull-request next to push', () => {
    for (const kind of GIT_KINDS) expect(AUTONOMY_OPERATION_KINDS).toContain(kind);
  });

  // Before spec v1.1.0 hosts sent commit and PR creation as `push`. Splitting the
  // kinds must not change who may do them: both keep push's band (R3). Whether
  // a local commit should be lower is a separate decision (backlog REG-015).
  it('classifies a commit and a pull request like a push, R3 (authorization unchanged)', () => {
    expect(classifyOperation('commit' as AutonomyOperationKind)).toBe('R3');
    expect(classifyOperation('push')).toBe('R3');
    expect(classifyOperation('pull-request' as AutonomyOperationKind)).toBe('R3');
  });
});

describe.each(GIT_KINDS)('POL-06 for %s', (kind) => {
  it('denies in enforced mode when checks failed (evidenceFresh: false)', () => {
    const d = decideOperation(op(kind, false), enforced);
    expect(d.verdict).toBe('DENY');
    expect(d.ruleIds).toEqual(['POL-06']);
  });

  it('denies in enforced mode when evidence is stale (reported as not fresh)', () => {
    const d = decideOperation(op(kind, false), { ...enforced, ceiling: 'R3' });
    expect(d.verdict).toBe('DENY');
    expect(d.ruleIds).toEqual(['POL-06']);
  });

  it('fails closed when the check status is missing', () => {
    const d = decideOperation(op(kind), enforced);
    expect(d.verdict).toBe('DENY');
    expect(d.ruleIds).toEqual(['POL-06']);
  });

  it('fails closed when the check status is unknown (not a boolean)', () => {
    for (const unknown of ['unknown', 'pass', 1, null]) {
      const d = decideOperation(op(kind, unknown), enforced);
      expect(d.verdict).toBe('DENY');
      expect(d.ruleIds).toEqual(['POL-06']);
    }
  });

  it('allows with current, passing evidence when no other rule fires', () => {
    const d = decideOperation(op(kind, true), enforced);
    expect(d.verdict).toBe('ALLOW');
    expect(d.ruleIds).toEqual([]);
  });

  it('asks in advisory mode, so a human can authorize it', () => {
    const d = decideOperation(op(kind, false), advisory);
    expect(d.verdict).toBe('ASK');
    expect(d.ruleIds).toEqual(['POL-06']);
  });

  it('names the requested action in the audit line', () => {
    const d = decideOperation(op(kind, false), enforced);
    expect(d.auditLine).toMatch(/^verdict=DENY risk=R[0-4] rules=POL-06 /);
    expect(d.auditLine).toContain(`kind=${kind}`);
  });
});

describe('POL-06 alongside the other rules', () => {
  it('still reports POL-01 and POL-06 together on a force push without evidence', () => {
    const d = decideOperation({ kind: 'push', forcePushToProtectedBranch: true }, enforced);
    expect(d.verdict).toBe('DENY');
    expect(d.ruleIds).toEqual(['POL-01', 'POL-06']);
  });

  it('keeps release and publish gated as before', () => {
    for (const kind of ['release', 'publish'] as const) {
      expect(decideOperation({ kind, evidenceFresh: false }, enforced).ruleIds).toEqual(['POL-06']);
      expect(decideOperation({ kind }, enforced).ruleIds).toEqual(['POL-06']);
      expect(decideOperation({ kind, evidenceFresh: true }, enforced).verdict).toBe('ALLOW');
    }
  });

  it('does not gate workspace edits on evidence', () => {
    const d = decideOperation({ kind: 'write', withinContractPaths: true }, enforced);
    expect(d.verdict).toBe('ALLOW');
  });

  it('lockdown still denies a push, a pull request and a commit, even with fresh evidence', () => {
    expect(decideOperation(op('push', true), lockdown).verdict).toBe('DENY');
    expect(decideOperation(op('pull-request', true), lockdown).verdict).toBe('DENY');
    expect(decideOperation(op('commit', true), lockdown).verdict).toBe('DENY');
  });

  // The split must not loosen anything a host could do when it sent `push`.
  it.each(['R0', 'R1', 'R2', 'R3', 'R4'] as const)(
    'a fresh commit or PR gets the same verdict as a fresh push under ceiling %s',
    (ceiling) => {
      for (const strictness of ['advisory', 'enforced', 'lockdown'] as const) {
        const ctx = { strictness, ceiling } as AutonomyContext;
        const push = decideOperation(op('push', true), ctx).verdict;
        expect(decideOperation(op('commit', true), ctx).verdict).toBe(push);
        expect(decideOperation(op('pull-request', true), ctx).verdict).toBe(push);
      }
    },
  );

  it('records an unknown kind without echoing it into the audit line', () => {
    const d = decideOperation(op('teleport; rm -rf /'), enforced);
    expect(d.ruleIds).toEqual(['POL-10']);
    expect(d.auditLine).toContain('kind=unknown');
    expect(d.auditLine).not.toContain('teleport');
  });
});
