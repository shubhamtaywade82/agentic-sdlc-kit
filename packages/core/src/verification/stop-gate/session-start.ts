// packages/core/src/verification/stop-gate/session-start.ts
//
// Records the tree a session starts on (the SessionStart hook, ADR-0052).

import { Errors, type ProjectProfile, type Result } from '@agentic-sdlc-kit/contracts';
import {
  createStopGateBaseline,
  failingCategories,
  readStopGateBaseline,
  type StopGateBaseline,
} from './baseline.js';
import { runPlannedChecks } from './checks.js';
import { fingerprintTree } from './fingerprint.js';
import { stopGateCommands, type PlannedCommand } from './plan.js';

export interface SessionStartOptions {
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  runChecks?: boolean;
  /** The host's session id. Without one nothing is recorded. */
  sessionId?: string;
}

async function startingBaseline(
  planned: readonly PlannedCommand[],
  projectRoot: string,
  sessionId: string,
  opts: SessionStartOptions,
): Promise<Result<StopGateBaseline | null>> {
  const commands = planned.map((p) => p.command);
  const fingerprint = await fingerprintTree(projectRoot, commands, opts.env ?? process.env);
  if (fingerprint === null) return { ok: true, value: null };
  let failing: StopGateBaseline['failing'] = null;
  if (opts.runChecks === true) {
    const checksRes = await runPlannedChecks(planned, projectRoot, opts.timeoutMs);
    if (!checksRes.ok) return checksRes;
    failing = failingCategories(checksRes.value);
  }
  const at = new Date().toISOString();
  return { ok: true, value: { schemaVersion: 2, sessionId, fingerprint, at, failing } };
}

/**
 * Record the starting tree once per session. Cheap by default: only the
 * fingerprint, so the first stop on an unchanged tree learns which categories
 * already failed. With `runChecks` (profile `stopGate.baseline: checks`) the
 * checks run now, so a session that edits before its first stop still knows its
 * starting point. A session that already has a baseline keeps it. Null when
 * there is no session id, nothing is configured or git is unavailable (no
 * baseline: the stricter direction).
 */
export async function recordStopGateSessionStart(
  profile: ProjectProfile,
  projectRoot: string,
  opts: SessionStartOptions = {},
): Promise<Result<StopGateBaseline | null>> {
  const env = opts.env ?? process.env;
  const planned = stopGateCommands(profile);
  const { sessionId } = opts;
  if (!sessionId || planned.length === 0) return { ok: true, value: null };
  const existing = await readStopGateBaseline(projectRoot, env, sessionId);
  if (existing !== null) return { ok: true, value: existing };
  const res = await startingBaseline(planned, projectRoot, sessionId, opts);
  if (!res.ok || res.value === null) return res;
  try {
    const created = await createStopGateBaseline(projectRoot, res.value, env);
    return { ok: true, value: created ? res.value : null };
  } catch (cause) {
    return {
      ok: false,
      error: Errors.internal('cannot record the stop-gate session baseline', {}, cause),
    };
  }
}
