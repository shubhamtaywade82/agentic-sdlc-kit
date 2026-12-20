// packages/core/src/verification/stop-gate/baseline.ts
//
// The session baseline (ADR-0052): the tree the session started on and, once
// known, which check categories already failed on it. A failure that was
// there before the agent changed anything is the developer's starting point,
// not the agent's unfinished work, so the Stop hook reports it without
// blocking (stopGate.preexisting: advise, the default).
//
// A missing or unreadable baseline means "unknown": the gate then behaves as
// it did before baselines existed, which is the stricter direction.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { kitStateRoot } from '../../workflows/state-root.js';
import type { StopGateCategory } from './types.js';

export interface StopGateBaseline {
  readonly schemaVersion: 1;
  /** Tree+commands fingerprint at session start. */
  readonly fingerprint: string;
  readonly at: string;
  /** Categories failing on that tree; null until a run on that tree tells us. */
  readonly failing: readonly StopGateCategory[] | null;
}

export function stopGateBaselinePath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate-baseline.json');
}

function isBaseline(value: unknown): value is StopGateBaseline {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Partial<Record<keyof StopGateBaseline, unknown>>;
  const failingOk =
    b.failing === null ||
    (Array.isArray(b.failing) && b.failing.every((c) => typeof c === 'string'));
  return (
    b.schemaVersion === 1 &&
    typeof b.fingerprint === 'string' &&
    typeof b.at === 'string' &&
    failingOk
  );
}

/** The recorded baseline, or null when absent or unreadable (unknown = no baseline). */
export async function readStopGateBaseline(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<StopGateBaseline | null> {
  try {
    const parsed: unknown = JSON.parse(
      await fs.readFile(stopGateBaselinePath(projectRoot, env), 'utf8'),
    );
    return isBaseline(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeStopGateBaseline(
  projectRoot: string,
  baseline: StopGateBaseline,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const file = stopGateBaselinePath(projectRoot, env);
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, file);
}

/**
 * Failing categories that the baseline did not already have. Null when the
 * baseline cannot answer (unknown failing set, or a different session tree
 * that the caller did not match).
 */
export function newFailures(
  failing: readonly StopGateCategory[],
  baseline: StopGateBaseline | null,
): readonly StopGateCategory[] | null {
  if (baseline === null || baseline.failing === null) return null;
  const before = new Set(baseline.failing);
  return failing.filter((c) => !before.has(c));
}
