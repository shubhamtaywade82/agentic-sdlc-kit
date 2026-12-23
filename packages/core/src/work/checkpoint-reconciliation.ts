// Crash recovery and checkpoint reconciliation (D3-REC-03).
//
// Pure. A checkpoint is recovery evidence only when its schema, digest,
// feature identity and persisted chain all verify. A missing or edited
// checkpoint is refused rather than silently treated as an empty run.

export type CheckpointReconciliationAction =
  | 'recover_from_checkpoint'
  | 'keep_current_state'
  | 'refuse';

export interface CheckpointReconciliationInput {
  readonly checkpointPresent: boolean;
  readonly schemaValid: boolean;
  readonly digestValid: boolean;
  readonly featureIdMatches: boolean;
  readonly chainsValid: boolean;
  readonly currentStatePresent: boolean;
  readonly currentStateDigest?: string;
  readonly checkpointDigest?: string;
}

export interface CheckpointReconciliationResult {
  readonly action: CheckpointReconciliationAction;
  readonly reasons: readonly string[];
}

export function reconcileCheckpoint(
  input: CheckpointReconciliationInput,
): CheckpointReconciliationResult {
  const reasons: string[] = [];

  if (!input.checkpointPresent) {
    reasons.push('no checkpoint is available');
    return { action: 'refuse', reasons };
  }
  if (!input.schemaValid) {
    reasons.push('checkpoint schema is invalid');
    return { action: 'refuse', reasons };
  }
  if (!input.digestValid) {
    reasons.push('checkpoint digest does not verify');
    return { action: 'refuse', reasons };
  }
  if (!input.featureIdMatches) {
    reasons.push('checkpoint belongs to a different feature run');
    return { action: 'refuse', reasons };
  }
  if (!input.chainsValid) {
    reasons.push('checkpoint run-state chains do not verify');
    return { action: 'refuse', reasons };
  }

  if (
    input.currentStatePresent &&
    input.currentStateDigest !== undefined &&
    input.currentStateDigest === input.checkpointDigest
  ) {
    reasons.push('current state already matches the verified checkpoint');
    return { action: 'keep_current_state', reasons };
  }

  reasons.push('recover the run from the verified checkpoint');
  if (input.currentStatePresent) {
    reasons.push('preserve the corrupt or stale state as evidence before replacing it');
  }
  return { action: 'recover_from_checkpoint', reasons };
}
