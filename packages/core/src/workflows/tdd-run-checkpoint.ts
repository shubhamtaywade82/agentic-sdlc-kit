// packages/core/src/workflows/tdd-run-checkpoint.ts
//
// SPEC §13.3/§13.4 — checkpoints beside the authoritative state files.
//
// Every save writes a checkpoint containing the exact state and a digest
// over it. The digest makes an edited checkpoint detectable; the state
// copy makes a corrupt authoritative file recoverable through the
// explicit recovery path (never by silently resetting to an empty run).
//
// The writer/reader are generic over the state kind: the TDD run store
// adds feature-id and record-chain checks on top, the application
// workflow uses the digest guarantee directly. One implementation.

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { verifyRunStateChains } from './run-state-integrity.js';
import type { FeatureRunState } from './tdd-run-store.js';

export const CHECKPOINT_SCHEMA_VERSION = 1 as const;

export interface StateCheckpoint {
  readonly schemaVersion: typeof CHECKPOINT_SCHEMA_VERSION;
  readonly savedAt: string;
  readonly stateDigest: string;
  readonly state: unknown;
}

export interface FeatureRunCheckpoint extends StateCheckpoint {
  readonly featureId: string;
  readonly state: FeatureRunState;
}

/** Checkpoint lives beside the state it mirrors. */
export function checkpointPathFor(statePath: string): string {
  return `${statePath}.checkpoint`;
}

/** Digest of the canonical serialization used when the checkpoint was written. */
export function stateDigestOf(state: object): string {
  return createHash('sha256').update(JSON.stringify(state)).digest('hex');
}

export async function writeStateCheckpoint(
  statePath: string,
  state: object,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const target = checkpointPathFor(statePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const file = {
    schemaVersion: CHECKPOINT_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    stateDigest: stateDigestOf(state),
    state,
    ...extra,
  };
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(file, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, target);
}

export async function readStateCheckpoint(statePath: string): Promise<Result<StateCheckpoint>> {
  const target = checkpointPathFor(statePath);
  let raw: StateCheckpoint;
  try {
    raw = JSON.parse(await fs.readFile(target, 'utf8')) as StateCheckpoint;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        ok: false,
        error: Errors.contractInvalid(`No state checkpoint found at ${target}`),
      };
    }
    return {
      ok: false,
      error: Errors.internal(`Corrupted state checkpoint at ${target}: ${(err as Error).message}`),
    };
  }

  if (
    raw === null ||
    raw.schemaVersion !== CHECKPOINT_SCHEMA_VERSION ||
    typeof raw.savedAt !== 'string' ||
    typeof raw.stateDigest !== 'string' ||
    typeof raw.state !== 'object' ||
    raw.state === null
  ) {
    return {
      ok: false,
      error: Errors.contractInvalid(`Corrupted state checkpoint at ${target}`),
    };
  }

  const actual = stateDigestOf(raw.state);
  if (actual !== raw.stateDigest) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `State checkpoint at ${target} fails its digest verification ` +
          `(expected ${raw.stateDigest}, computed ${actual}): the checkpoint was edited ` +
          `after it was written — refusing to treat it as recovery evidence`,
      ),
    };
  }
  return { ok: true, value: raw };
}

export async function writeFeatureRunCheckpoint(
  statePath: string,
  state: FeatureRunState,
): Promise<void> {
  await writeStateCheckpoint(statePath, state, { featureId: state.featureId });
}

export async function readFeatureRunCheckpoint(
  statePath: string,
  featureId: string,
): Promise<Result<FeatureRunCheckpoint>> {
  const base = await readStateCheckpoint(statePath);
  if (!base.ok) return base;
  const raw = base.value as FeatureRunCheckpoint;

  if (raw.featureId !== featureId) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Feature run checkpoint at ${checkpointPathFor(statePath)} belongs to ` +
          `'${raw.featureId}', not '${featureId}'`,
      ),
    };
  }

  const chains = verifyRunStateChains(raw.state, featureId, checkpointPathFor(statePath));
  if (!chains.ok) return chains;
  return { ok: true, value: raw };
}
