// packages/core/src/workflows/tdd-run-checkpoint.ts
//
// NEMESIS §13.3/§13.4 — checkpoints beside the authoritative run state.
//
// Every save writes a checkpoint containing the exact state and a digest
// over it. The digest makes an edited checkpoint detectable; the state
// copy makes a corrupt authoritative file recoverable through the
// explicit recovery path (never by silently resetting to an empty run).

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { verifyRunStateChains } from './run-state-integrity.js';
import type { FeatureRunState } from './tdd-run-store.js';

export const CHECKPOINT_SCHEMA_VERSION = 1 as const;

export interface FeatureRunCheckpoint {
  readonly schemaVersion: typeof CHECKPOINT_SCHEMA_VERSION;
  readonly featureId: string;
  readonly savedAt: string;
  readonly stateDigest: string;
  readonly state: FeatureRunState;
}

/** Checkpoint lives beside the state it mirrors. */
export function checkpointPathFor(statePath: string): string {
  return `${statePath}.checkpoint`;
}

/** Digest of the canonical serialization used when the checkpoint was written. */
export function stateDigestOf(state: FeatureRunState): string {
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

export async function writeFeatureRunCheckpoint(
  statePath: string,
  state: FeatureRunState,
): Promise<void> {
  const checkpoint: FeatureRunCheckpoint = {
    schemaVersion: CHECKPOINT_SCHEMA_VERSION,
    featureId: state.featureId,
    savedAt: new Date().toISOString(),
    stateDigest: stateDigestOf(state),
    state,
  };
  const target = checkpointPathFor(statePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(checkpoint, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, target);
}

export async function readFeatureRunCheckpoint(
  statePath: string,
  featureId: string,
): Promise<Result<FeatureRunCheckpoint>> {
  const target = checkpointPathFor(statePath);
  let raw: FeatureRunCheckpoint;
  try {
    raw = JSON.parse(await fs.readFile(target, 'utf8')) as FeatureRunCheckpoint;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        ok: false,
        error: Errors.contractInvalid(`No feature run checkpoint found for ${featureId} at ${target}`),
      };
    }
    return {
      ok: false,
      error: Errors.internal(`Corrupted feature run checkpoint at ${target}: ${(err as Error).message}`),
    };
  }

  if (
    raw === null ||
    raw.schemaVersion !== CHECKPOINT_SCHEMA_VERSION ||
    raw.featureId !== featureId ||
    typeof raw.state !== 'object' ||
    raw.state === null
  ) {
    return {
      ok: false,
      error: Errors.contractInvalid(`Corrupted feature run checkpoint at ${target}`),
    };
  }

  const actual = stateDigestOf(raw.state);
  if (actual !== raw.stateDigest) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Feature run checkpoint for ${featureId} fails its digest verification ` +
          `(expected ${raw.stateDigest}, computed ${actual}): the checkpoint was edited ` +
          `after it was written — refusing to treat it as recovery evidence`,
      ),
    };
  }

  const chains = verifyRunStateChains(raw.state, featureId, target);
  if (!chains.ok) return chains;
  return { ok: true, value: raw };
}
