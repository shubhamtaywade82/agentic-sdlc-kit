import { describe, expect, it } from 'vitest';
import { classifyTimeout, mayCancel, reconcileInterruption, newAttemptId } from './cancellation.js';

describe('cancellation and timeout', () => {
  it('classifies a timeout before an effect', () => {
    const result = classifyTimeout(false, false);
    expect(result.kind).toBe('before_effect');
    expect(result.sideEffectCertainty).toBe('none');
  });

  it('classifies a timeout after an uncertain external effect', () => {
    const result = classifyTimeout(true, true);
    expect(result.kind).toBe('after_uncertain_effect');
    expect(result.sideEffectCertainty).toBe('uncertain');
  });

  it('allows cancellation only while running', () => {
    expect(mayCancel('running')).toBe(true);
    expect(mayCancel('completed')).toBe(false);
  });

  it('stops a completed attempt', () => {
    const result = reconcileInterruption({
      status: 'completed',
      sideEffectCertainty: 'none',
      repositoryChanged: false,
      checkpointAvailable: true,
    });
    expect(result.next).toBe('stop');
  });

  it('reconciles an uncertain effect before retry', () => {
    const result = reconcileInterruption({
      status: 'timed_out',
      sideEffectCertainty: 'uncertain',
      repositoryChanged: false,
      checkpointAvailable: true,
    });
    expect(result.next).toBe('reconcile_then_retry');
  });

  it('creates a distinct retry attempt id', () => {
    const first = newAttemptId();
    const second = newAttemptId(first);
    expect(second).not.toBe(first);
    expect(second.startsWith(`${first}:retry:`)).toBe(true);
  });
});
