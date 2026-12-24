// Retry identity and side-effect certainty (D3-REC-04).
//
// Pure. A retry is a new attempt with a new identity, never a blind repetition
// of an uncertain effect. The helper classifies the failure, checks effect
// certainty, and states whether reconciliation is required first.

import { randomUUID } from 'node:crypto';

export type FailureKind = 'transient' | 'permanent' | 'unknown';

export type SideEffectCertainty = 'none' | 'observed' | 'uncertain';

export interface RetryAssessment {
  readonly canRetry: boolean;
  readonly requiresReconciliation: boolean;
  readonly repeatAllowed: boolean;
  readonly newAttemptId: string;
  readonly reasons: readonly string[];
}

export function classifyRetryFailure(error: string): FailureKind {
  const text = error.toLowerCase();
  if (/\b(timeout|timed out|econnreset|econnrefused|429|503|temporar|retry)\b/.test(text)) return 'transient';
  if (/\b(not found|invalid|forbidden|unauthorized|400|401|403|404)\b/.test(text)) return 'permanent';
  return 'unknown';
}

export function assessRetry(options: {
  readonly failure: string;
  readonly sideEffectCertainty: SideEffectCertainty;
  readonly idempotent: boolean;
  readonly previousAttemptId?: string;
}): RetryAssessment {
  const reasons: string[] = [];
  const failureKind = classifyRetryFailure(options.failure);
  const newAttemptId = options.previousAttemptId === undefined
    ? randomUUID()
    : `${options.previousAttemptId}:retry:${randomUUID()}`;

  if (failureKind === 'permanent') {
    reasons.push('failure is permanent; retrying the same action will not help');
    return { canRetry: false, requiresReconciliation: false, repeatAllowed: false, newAttemptId, reasons };
  }

  if (options.sideEffectCertainty === 'uncertain') {
    reasons.push('a prior effect is uncertain; reconcile actual state before retrying');
    return {
      canRetry: true,
      requiresReconciliation: true,
      repeatAllowed: options.idempotent,
      newAttemptId,
      reasons,
    };
  }

  if (options.sideEffectCertainty === 'observed' && !options.idempotent) {
    reasons.push('the effect was observed and the action is not idempotent');
    return { canRetry: false, requiresReconciliation: true, repeatAllowed: false, newAttemptId, reasons };
  }

  reasons.push('retry is permitted with a new attempt identity');
  return {
    canRetry: true,
    requiresReconciliation: false,
    repeatAllowed: true,
    newAttemptId,
    reasons,
  };
}