import { describe, expect, it } from 'vitest';
import { reconcileCheckpoint } from './checkpoint-reconciliation.js';

describe('checkpoint reconciliation', () => {
  it('refuses when no checkpoint exists', () => {
    const result = reconcileCheckpoint({
      checkpointPresent: false,
      schemaValid: true,
      digestValid: true,
      featureIdMatches: true,
      chainsValid: true,
      currentStatePresent: true,
    });
    expect(result.action).toBe('refuse');
  });

  it('refuses an edited checkpoint', () => {
    const result = reconcileCheckpoint({
      checkpointPresent: true,
      schemaValid: true,
      digestValid: false,
      featureIdMatches: true,
      chainsValid: true,
      currentStatePresent: true,
    });
    expect(result.action).toBe('refuse');
  });

  it('keeps the current state when it matches', () => {
    const result = reconcileCheckpoint({
      checkpointPresent: true,
      schemaValid: true,
      digestValid: true,
      featureIdMatches: true,
      chainsValid: true,
      currentStatePresent: true,
      currentStateDigest: 'abc',
      checkpointDigest: 'abc',
    });
    expect(result.action).toBe('keep_current_state');
  });

  it('recovers from a verified checkpoint', () => {
    const result = reconcileCheckpoint({
      checkpointPresent: true,
      schemaValid: true,
      digestValid: true,
      featureIdMatches: true,
      chainsValid: true,
      currentStatePresent: true,
      currentStateDigest: 'corrupt',
      checkpointDigest: 'abc',
    });
    expect(result.action).toBe('recover_from_checkpoint');
  });
});
