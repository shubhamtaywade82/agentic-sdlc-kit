// packages/core/src/verification/stop-gate/baseline.ts
//
// The session baseline (ADR-0052): the tree one agent session started on and,
// once known, which check categories already failed on it. A failure that was
// there before the agent changed anything is the developer's starting point,
// not the agent's unfinished work, so the Stop hook reports it without
// blocking (stopGate.preexisting: advise, the default).
//
// A baseline belongs to one host session and is created once: a later session
// start (compaction, resume, a hand-run command) cannot move the starting
// point onto the agent's own edits. A missing, unreadable or foreign baseline
// means "unknown": the gate then behaves as it did before baselines existed,
// which is the stricter direction.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { kitStateRoot } from '../../workflows/state-root.js';
import { sha256 } from './digest.js';
import type { StopGateCategory, StopGateCheckResult } from './types.js';

export interface StopGateBaseline {
  readonly schemaVersion: 2;
  /** The host session this starting point belongs to. */
  readonly sessionId: string;
  /** Tree+commands fingerprint at session start. */
  readonly fingerprint: string;
  readonly at: string;
  /** Categories failing on that tree; null until a run on that tree tells us. */
  readonly failing: readonly StopGateCategory[] | null;
}

/** One file per session. The id is hashed: it comes from the host and names a file. */
export function stopGateBaselinePath(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  sessionId = '',
): string {
  const name = `${sha256(sessionId)}.json`;
  return path.join(kitStateRoot(projectRoot, env), 'state', 'stop-gate-baselines', name);
}

function isBaseline(value: unknown): value is StopGateBaseline {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Partial<Record<keyof StopGateBaseline, unknown>>;
  const failingOk =
    b.failing === null ||
    (Array.isArray(b.failing) && b.failing.every((c) => typeof c === 'string'));
  return (
    b.schemaVersion === 2 &&
    typeof b.sessionId === 'string' &&
    typeof b.fingerprint === 'string' &&
    typeof b.at === 'string' &&
    failingOk
  );
}

/** This session's baseline, or null when absent, unreadable or the session is unknown. */
export async function readStopGateBaseline(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  sessionId?: string,
): Promise<StopGateBaseline | null> {
  if (!sessionId) return null;
  try {
    const file = stopGateBaselinePath(projectRoot, env, sessionId);
    const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
    return isBaseline(parsed) && parsed.sessionId === sessionId ? parsed : null;
  } catch {
    return null;
  }
}

function serialize(baseline: StopGateBaseline): string {
  return `${JSON.stringify(baseline, null, 2)}\n`;
}

/** Create the session's baseline. False when it already has one, which stays as it was. */
export async function createStopGateBaseline(
  projectRoot: string,
  baseline: StopGateBaseline,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const file = stopGateBaselinePath(projectRoot, env, baseline.sessionId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    await fs.writeFile(file, serialize(baseline), { encoding: 'utf8', flag: 'wx' });
    return true;
  } catch (cause) {
    if ((cause as { code?: string }).code === 'EEXIST') return false;
    throw cause;
  }
}

/** Replace an existing baseline: only to fill in what failed on the starting tree. */
export async function writeStopGateBaseline(
  projectRoot: string,
  baseline: StopGateBaseline,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const file = stopGateBaselinePath(projectRoot, env, baseline.sessionId);
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(tmp, serialize(baseline), 'utf8');
  await fs.rename(tmp, file);
}

export function failingCategories(checks: readonly StopGateCheckResult[]): StopGateCategory[] {
  return [...new Set(checks.filter((c) => !c.passed).map((c) => c.category))];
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
