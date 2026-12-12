// packages/core/src/dashboard/checkpoint-snapshot.ts
//
// The checkpoint section: whether the run's state checkpoint verifies its own
// digest, and whether it still matches the live state. A checkpoint is written
// on every state save, so a mismatch means the state file was changed outside
// the kit.

import type { RunCheckpointSnapshot } from '@agentic-sdlc-kit/contracts';
import { featureRunPath, type FeatureRunState } from '../workflows/tdd-run-store.js';
import { readFeatureRunCheckpoint, stateDigestOf } from '../workflows/tdd-run-checkpoint.js';

export async function buildCheckpointSnapshot(
  projectRoot: string,
  featureId: string,
  state: FeatureRunState | null,
): Promise<RunCheckpointSnapshot> {
  const checkpoint = await readFeatureRunCheckpoint(featureRunPath(projectRoot, featureId), featureId);
  if (!checkpoint.ok) {
    return { status: 'unavailable', reason: checkpoint.error.message, savedAt: null, inSync: null };
  }
  const savedAt = checkpoint.value.savedAt;
  if (state === null) return { status: 'ok', savedAt, inSync: null };
  const inSync = stateDigestOf(state) === checkpoint.value.stateDigest;
  if (inSync) return { status: 'ok', savedAt, inSync: true };
  return {
    status: 'partial',
    reason: 'state file differs from its checkpoint: it was changed outside the kit after the last save',
    savedAt,
    inSync: false,
  };
}
