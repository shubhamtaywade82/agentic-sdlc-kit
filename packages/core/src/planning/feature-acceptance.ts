// packages/core/src/planning/feature-acceptance.ts
//
// `kit accept-changes` as one human decision. It re-locks the acceptance criteria (ADR-0033,
// criteria-lock.ts) and re-pins the plan, spec and profile (B-01, control-pins.ts). The phase gates
// read both, so one human acceptance moves both.
//
// Either side may be absent. A feature with no criteria lock (a run that predates criteria locking)
// still gets its control pins accepted. A feature with a criteria lock and no run has nothing to
// pin yet, so the control side is null and start pins it later. A feature with neither has nothing
// to accept, and the command refuses rather than report a false success.
//
// Both acceptances are idempotent. If the second write fails after the first succeeded, running the
// command again completes it: the first becomes a no-op.

import { Errors, type JournalActor, type Result } from '@agentic-sdlc-kit/contracts';
import {
  acceptCriteriaChanges,
  readCriteriaLock,
  type AcceptCriteriaOptions,
  type AcceptCriteriaReport,
} from './criteria-lock.js';
import {
  acceptControlPins,
  hasControlBaseline,
  type ControlPinsReport,
} from './control-pins.js';

export interface AcceptFeatureChangesOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  /** The DECLARED actor (ADR-0021); anything other than human refuses in both gates. */
  readonly actor: JournalActor;
  readonly preview?: boolean;
  /** Host-attested approval, recorded on the criteria acceptance. Audit only, never authorization. */
  readonly authorization?: AcceptCriteriaOptions['authorization'];
}

export interface FeatureAcceptanceReport {
  /** The criteria re-lock, or null when the feature has no criteria lock. */
  readonly criteria: AcceptCriteriaReport | null;
  /** The control re-pin, or null when no run has started and nothing is pinned. */
  readonly controlPlane: ControlPinsReport | null;
}

export async function acceptFeatureChanges(
  opts: AcceptFeatureChangesOptions,
): Promise<Result<FeatureAcceptanceReport>> {
  const lock = await readCriteriaLock(opts.projectRoot, opts.featureId);
  if (!lock.ok) return lock;
  const baseline = await hasControlBaseline(opts.projectRoot, opts.featureId);
  if (!baseline.ok) return baseline;
  if (lock.value === null && !baseline.value) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Nothing to accept for ${opts.featureId}: no criteria lock exists and no run has started, ` +
          `so nothing is pinned.`,
      ),
    };
  }

  let criteria: AcceptCriteriaReport | null = null;
  if (lock.value !== null) {
    const accepted = await acceptCriteriaChanges(opts);
    if (!accepted.ok) return accepted;
    criteria = accepted.value;
  }

  let controlPlane: ControlPinsReport | null = null;
  if (baseline.value) {
    const pinned = await acceptControlPins(opts);
    if (!pinned.ok) return pinned;
    controlPlane = pinned.value;
  }
  return { ok: true, value: { criteria, controlPlane } };
}
