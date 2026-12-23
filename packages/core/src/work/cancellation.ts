// Cancellation and timeout handling (D3-REC-02).
//
// Pure helpers for classifying an interrupted attempt and deciding what the
// next step may be. A timeout after an uncertain external effect is never
// treated as proof that the effect did not happen, and a cancelled attempt
// never authorizes a blind retry.

import { randomUUID } from 'node:crypto';

export type AttemptStatus =
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'timed_out'
  | 'interrupted';

export type TimeoutKind = 'before_effect' | 'after_uncertain_effect';

export type SideEffectCertainty = 'none' | 'observed' | 'uncertain';

export interface TimeoutClassification {
  readonly kind: TimeoutKind;
  readonly sideEffectCertainty: SideEffectCertainty;
}

export interface ReconciliationDecision {
  readonly next: 'resume' | 'retry_with_new_attempt' | 'reconcile_then_retry' | 'stop';
  readonly reasons: readonly string[];
}

export function classifyTimeout(
  effectStarted: boolean,
  externalEffects: boolean,
): TimeoutClassification {
  if (!effectStarted) {
    return { kind: 'before_effect', sideEffectCertainty: 'none' };
  }
  return {
    kind: 'after_uncertain_effect',
    sideEffectCertainty: externalEffects ? 'uncertain' : 'observed',
  };
}

export function mayCancel(status: AttemptStatus): boolean {
  return status === 'running';
}

export function reconcileInterruption(options: {
  readonly status: AttemptStatus;
  readonly sideEffectCertainty: SideEffectCertainty;
  readonly repositoryChanged: boolean;
  readonly checkpointAvailable: boolean;
}): ReconciliationDecision {
  const reasons: string[] = [];
  if (options.status === 'completed') {
    reasons.push('attempt already completed; do not repeat it');
    return { next: 'stop', reasons };
  }
  if (options.sideEffectCertainty === 'uncertain') {
    reasons.push('prior external effect is uncertain; reconcile before retrying');
    return { next: 'reconcile_then_retry', reasons };
  }
  if (options.repositoryChanged) {
    reasons.push('repository state changed during the attempt');
    if (options.checkpointAvailable) {
      reasons.push('resume from the verified checkpoint');
      return { next: 'resume', reasons };
    }
    return { next: 'reconcile_then_retry', reasons };
  }
  if (options.checkpointAvailable) {
    reasons.push('resume from the verified checkpoint');
    return { next: 'resume', reasons };
  }
  reasons.push('no checkpoint available; retry with a new attempt id');
  return { next: 'retry_with_new_attempt', reasons };
}

export function newAttemptId(previous?: string): string {
  const id = randomUUID();
  return previous === undefined ? id : `${previous}:retry:${id}`;
}
