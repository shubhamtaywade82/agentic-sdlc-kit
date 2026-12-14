// packages/core/src/planning/criteria-lock/refusals.ts
//
// The refusals the gate returns. Each names the feature, the reason, and the
// human path out: `kit accept-changes`. Two drift refusals differ only in
// wording, because grooming runs with no live run behind it.

import { Errors, type CriteriaDrift, type Result } from '@agentic-sdlc-kit/contracts';
import { describeCriteriaDrift } from './drift.js';

export function lockMissingRefusal(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria lock is missing for ${featureId} although the journal ` +
        `recorded one — a lock deleted mid-run is a plan that changed behind the ` +
        `run's back. Restore the lock file or re-lock deliberately: ` +
        `\`kit accept-changes ${featureId}\` (human-only).`,
    ),
  };
}

export function rewrittenWithoutAcceptance(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria lock for ${featureId} carries a hash the journal never ` +
        `recorded — the lock was rewritten without a human acceptance decision. ` +
        `Re-lock deliberately: \`kit accept-changes ${featureId}\` (human-only).`,
    ),
  };
}

export function inconsistentLock(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria lock for ${featureId} is internally inconsistent — the lock's ` +
        `hash does not cover its entries, so the lock file was edited after it was ` +
        `written. Restore it or re-lock deliberately: \`kit accept-changes ${featureId}\` ` +
        `(human-only).`,
    ),
  };
}

export function driftRefused(featureId: string, drift: readonly CriteriaDrift[]): Result<never> {
  const lines = drift.map((d) => `  - ${describeCriteriaDrift(d)}`);
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria drift refused for ${featureId}: the plan no longer matches ` +
        `the criteria locked when the run started.\n${lines.join('\n')}\n` +
        `Phase evidence may only be recorded against locked criteria. If this change ` +
        `is deliberate, a human accepts it: \`kit accept-changes ${featureId}\` (or ` +
        `\`kit accept-changes ${featureId} --preview\` to see the diff first).`,
    ),
  };
}

/** Grooming variant: no run is necessarily live — the lock is the residue of a previous one. */
export function driftRefusedAtGrooming(featureId: string, drift: readonly CriteriaDrift[]): Result<never> {
  const lines = drift.map((d) => `  - ${describeCriteriaDrift(d)}`);
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria drift refused for ${featureId}: a previous run locked ` +
        `this plan's criteria and the plan changed since.\n${lines.join('\n')}\n` +
        `A human accepts deliberate changes: \`kit accept-changes ${featureId}\` (or ` +
        `\`kit accept-changes ${featureId} --preview\` to see the diff first).`,
    ),
  };
}
