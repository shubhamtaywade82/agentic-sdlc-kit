// packages/core/src/planning/criteria-lock/accept/refusals.ts
//
// The refusals an acceptance can return. Each names the command the operator should run next.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { inSessionRoute } from '../../../approval/in-session.js';

export function humanOnlyRefusal(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `kit accept-changes ${featureId} is a human-only decision (ADR-0033): ` +
        `re-defining a run's acceptance criteria is exactly the authority the kit ` +
        `withholds from agents, because evidence recorded against criteria the ` +
        `agent itself wrote proves nothing. ` +
        inSessionRoute(['accept-changes', featureId], 'kit_accept_changes'),
    ),
  };
}

/** No lock at all: grooming owns the initial lock (`kit feature start`); there is nothing for a human to accept. */
export function nothingToAccept(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `Nothing to accept for ${featureId}: no criteria lock exists. ` +
        `Criteria are locked when the run starts: \`kit feature ${featureId} start\`.`,
    ),
  };
}

export function anchorNotPersisted(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Journal anchor for ${featureId} did not persist — the acceptance ` +
        `would not be recognized by the phase gates. Re-run ` +
        `\`kit accept-changes ${featureId}\` and inspect the journal file ` +
        `(\`kit journal ${featureId} --verify\`).`,
    ),
  };
}

export function acceptanceNotPersisted(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `The criteria lock for ${featureId} was rewritten but the journal did ` +
        `not durably record the acceptance — the phase gates would refuse this ` +
        `lock as a rewrite without acceptance. Re-run \`kit accept-changes ` +
        `${featureId}\` and inspect the journal file ` +
        `(\`kit journal ${featureId} --verify\`).`,
    ),
  };
}
