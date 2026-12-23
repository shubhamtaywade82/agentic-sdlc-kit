import { describe, expect, it } from 'vitest';
import { authorizeAction, actionDigest, type ActionAuthorizationApproval, type ActionAuthorizationRequest } from './action-authorization.js';

function base(overrides: Partial<ActionAuthorizationRequest> = {}): ActionAuthorizationRequest {
  return {
    actor: { kind: 'agent', host: 'opencode' },
    workId: 'BUG-101',
    taskId: 'TASK-001',
    actionType: 'kit.fix.verify',
    repositoryId: '/repo',
    repositoryRevision: 'abc123',
    workingTreeFingerprint: 'clean',
    planDigest: 'plan',
    specDigest: 'spec',
    profileDigest: 'profile',
    targetPaths: ['src/transfer.js'],
    effects: { localWrites: true, sharedStateChanges: false, externalEffects: false, destructive: false, reversibility: 'recoverable' },
    access: { subprocess: true },
    withinContractPaths: true,
    privileged: false,
    strictness: 'enforced',
    ceiling: 'R1',
    ...overrides,
  };
}

function approvalFor(request: ActionAuthorizationRequest, overrides: Partial<ActionAuthorizationApproval> = {}): ActionAuthorizationApproval {
  return {
    approver: 'human',
    expiresAt: '2026-12-31T00:00:00.000Z',
    actionDigest: actionDigest(request),
    ...overrides,
  };
}

describe('action authorization', () => {
  it('allows a bounded in-scope action', () => {
    const request = base();
    const decision = authorizeAction(request);
    expect(decision.verdict).toBe('ALLOW');
    expect(decision.actionDigest).toBe(actionDigest(request));
  });

  it('denies an action outside contract paths', () => {
    const request = base({ withinContractPaths: false });
    const decision = authorizeAction(request);
    expect(decision.verdict).toBe('DENY');
    expect(decision.ruleIds).toContain('POL-02');
  });

  it('requires approval for a privileged action', () => {
    const request = base({ privileged: true });
    const decision = authorizeAction(request);
    expect(decision.verdict).toBe('ASK');
    expect(decision.approvalGap).toBe('approval_required');
  });

  it('allows a privileged action with an exact unexpired approval', () => {
    const requestBase = base({ privileged: true });
    const approval = approvalFor(requestBase);
    const request = base({ privileged: true, approval, now: '2026-12-24T00:00:00.000Z' });
    const decision = authorizeAction(request);
    expect(decision.verdict).toBe('ALLOW');
    expect(decision.approvalDigest).toBeDefined();
  });

  it('rejects an approval whose digest no longer matches a changed action', () => {
    const original = base({ privileged: true });
    const approval = approvalFor(original);
    const changed = base({ privileged: true, targetPaths: ['src/other.js'], approval, now: '2026-12-24T00:00:00.000Z' });
    const decision = authorizeAction(changed);
    expect(decision.verdict).toBe('ASK');
    expect(decision.approvalGap).toBe('approval_mismatch');
  });

  it('rejects an expired approval', () => {
    const requestBase = base({ privileged: true });
    const approval = approvalFor(requestBase, { expiresAt: '2026-12-20T00:00:00.000Z' });
    const request = base({ privileged: true, approval, now: '2026-12-24T00:00:00.000Z' });
    const decision = authorizeAction(request);
    expect(decision.verdict).toBe('ASK');
    expect(decision.approvalGap).toBe('approval_expired');
  });

  it('rejects a reused approval', () => {
    const requestBase = base({ privileged: true });
    const approval = approvalFor(requestBase);
    const digest = createApprovalDigest(approval);
    const request = base({ privileged: true, approval, spentApprovalDigests: [digest], now: '2026-12-24T00:00:00.000Z' });
    const decision = authorizeAction(request);
    expect(decision.verdict).toBe('ASK');
    expect(decision.approvalGap).toBe('approval_reused');
  });

  it('produces a stable digest for the same material facts', () => {
    const a = actionDigest(base({ parameters: { x: 1, y: 2 } }));
    const b = actionDigest(base({ parameters: { y: 2, x: 1 } }));
    expect(a).toBe(b);
  });
});

// helper duplicated locally to avoid importing private approvalDigest
import { createHash } from 'node:crypto';
import { canonicalize } from '../workflows/journal.js';
function createApprovalDigest(approval: ActionAuthorizationApproval): string {
  return createHash('sha256').update(canonicalize(approval), 'utf8').digest('hex');
}
