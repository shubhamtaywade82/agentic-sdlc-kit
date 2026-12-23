import { describe, expect, it } from 'vitest';
import { assessRetry, classifyRetryFailure as classifyFailure } from './retry-identity.js';

describe('retry identity', () => {
  it('classifies a timeout as transient', () => {
    expect(classifyFailure('request timed out')).toBe('transient');
  });

  it('requires reconciliation for an uncertain effect', () => {
    const result = assessRetry({
      failure: 'timeout',
      sideEffectCertainty: 'uncertain',
      idempotent: false,
    });
    expect(result.canRetry).toBe(true);
    expect(result.requiresReconciliation).toBe(true);
    expect(result.repeatAllowed).toBe(false);
  });

  it('refuses a permanent failure', () => {
    const result = assessRetry({
      failure: '404 not found',
      sideEffectCertainty: 'none',
      idempotent: true,
    });
    expect(result.canRetry).toBe(false);
  });

  it('allows an idempotent retry', () => {
    const result = assessRetry({
      failure: 'timeout',
      sideEffectCertainty: 'none',
      idempotent: true,
      previousAttemptId: 'attempt-1',
    });
    expect(result.canRetry).toBe(true);
    expect(result.requiresReconciliation).toBe(false);
    expect(result.newAttemptId).not.toBe('attempt-1');
  });
});