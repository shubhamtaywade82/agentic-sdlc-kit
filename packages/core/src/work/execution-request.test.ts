import { describe, expect, it } from 'vitest';
import { executionRequestDigest, executionResultMatches, repositoryScopeStale } from './execution-request.js';

function request() {
  return {
    executionId: 'exec-1',
    attemptId: 'attempt-1',
    workId: 'work-1',
    taskId: 'task-1',
    planId: 'plan-1',
    planRevision: 1,
    objective: 'fix defect',
    contextSnapshotId: 'ctx-1',
    repositoryScopes: [{ repositoryId: 'repo-1', expectedHeadRevision: 'abc', expectedWorkingTreeFingerprint: 'clean' }],
    authorization: { policyDecisionIds: ['p1'], approvalIds: [], permittedOperations: ['write'], deniedOperations: [] },
    sideEffectProfile: { localWritesAllowed: true, externalEffectsAllowed: false, sideEffectClass: 'reversible' as const },
  };
}

describe('execution request correlation', () => {
  it('produces a stable digest', () => {
    expect(executionRequestDigest(request())).toBe(executionRequestDigest({ ...request(), inputArtifacts: [] }));
  });

  it('matches a result with the same identity and digest', () => {
    const r = request();
    const result = {
      executionId: r.executionId,
      attemptId: r.attemptId,
      workId: r.workId,
      taskId: r.taskId,
      requestDigest: executionRequestDigest(r),
    };
    expect(executionResultMatches(r, result)).toBe(true);
  });

  it('rejects a result with a stale digest', () => {
    const r = request();
    const result = {
      executionId: r.executionId,
      attemptId: r.attemptId,
      workId: r.workId,
      taskId: r.taskId,
      requestDigest: 'stale',
    };
    expect(executionResultMatches(r, result)).toBe(false);
  });

  it('detects a stale repository scope', () => {
    expect(repositoryScopeStale({ expectedHeadRevision: 'abc' }, 'def', 'clean')).toBe(true);
    expect(repositoryScopeStale({ expectedHeadRevision: 'abc' }, 'abc', 'clean')).toBe(false);
  });
});