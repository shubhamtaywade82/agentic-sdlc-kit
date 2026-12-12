// packages/core/src/workflows/tdd-run-recovery.ts
//
// NEMESIS §13.3 — corrupt state is never silently reset. Recovery is an
// explicit operation: it restores the exact checkpointed state, keeps
// the corrupt bytes for inspection, and refuses when no digest-verified
// checkpoint exists.

import { promises as fs } from 'node:fs';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { writeFeatureRunCheckpoint } from './tdd-run-checkpoint.js';
import {
  featureRunPath,
  loadFeatureRunState,
  readFeatureRunCheckpoint,
  type FeatureRunState,
} from './tdd-run-store.js';

export interface FeatureRunRecovery {
  readonly state: FeatureRunState;
  /** Where the corrupt file was preserved, or null when the state was healthy. */
  readonly archivedPath: string | null;
  readonly checkpointSavedAt: string;
}

function archiveStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

export async function recoverFeatureRunState(
  projectRoot: string,
  featureId: string,
): Promise<Result<FeatureRunRecovery>> {
  const target = featureRunPath(projectRoot, featureId);
  const healthy = await loadFeatureRunState(projectRoot, featureId);
  if (healthy.ok) {
    const checkpoint = await readFeatureRunCheckpoint(projectRoot, featureId);
    return {
      ok: true,
      value: {
        state: healthy.value,
        archivedPath: null,
        checkpointSavedAt: checkpoint.ok ? checkpoint.value.savedAt : '',
      },
    };
  }

  // A missing state is "start a run", not "recover": there is no corrupt
  // artifact to preserve and an empty default is exactly what §13.3 forbids.
  const exists = await fs.stat(target).then(
    () => true,
    () => false,
  );
  if (!exists) return healthy;

  const checkpoint = await readFeatureRunCheckpoint(projectRoot, featureId);
  if (!checkpoint.ok) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Controlled recovery refused for ${featureId}: the state at ${target} is unreadable ` +
          `(${healthy.error.message}), and no verified checkpoint is available ` +
          `(${checkpoint.error.message}). The corrupt file was left untouched.`,
      ),
    };
  }

  const archivedPath = `${target}.corrupt-${archiveStamp()}`;
  await fs.copyFile(target, archivedPath);
  const tmp = `${target}.${process.pid}.recovery.tmp`;
  await fs.writeFile(tmp, JSON.stringify(checkpoint.value.state, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, target);
  await writeFeatureRunCheckpoint(target, checkpoint.value.state);
  return {
    ok: true,
    value: {
      state: checkpoint.value.state,
      archivedPath,
      checkpointSavedAt: checkpoint.value.savedAt,
    },
  };
}
