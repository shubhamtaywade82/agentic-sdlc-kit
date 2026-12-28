// packages/core/src/planning/criteria-lock/accept.ts
//
// The human decision behind a criteria change (PORT-1), which the kit may make on cited evidence in
// autonomous mode (ADR-0062). It re-locks the plan's
// acceptance criteria after drift, and journal `criteria.accepted` so the
// enforcement cross-check recognizes the new lock. Human-only by design —
// an agent that could re-define "done" could make its own evidence
// meaningless.
//
// Outcomes, decided in this order:
//   1. no-op      — no drift and the journal anchor already matches
//   2. preview    — render the diff and the would-be hash, write nothing
//   3. repair     — no drift, but the journal never recorded the lock's hash:
//                   append the missing anchor, same lock
//   4. full       — drift: write a new lock, journal it, verify the journal
//
// The pieces live under ./accept/: types, refusals, state, outcome, apply.

import { type Result } from '@agentic-sdlc-kit/contracts';
import { automaticRefusal, decidesItself } from '../../approval/automatic.js';
import { acceptanceBlockers } from '../acceptance-blockers.js';
import { validateFeatureId } from '../../workflows/tdd-run-store.js';
import { humanOnlyRefusal } from './accept/refusals.js';
import { fullAcceptance, repairAnchor } from './accept/apply.js';
import { noOpOutcome, previewOutcome } from './accept/outcome.js';
import { loadAcceptState } from './accept/state.js';
import type { AcceptCriteriaOptions, AcceptCriteriaReport } from './accept/types.js';

export type { AcceptCriteriaOptions, AcceptCriteriaReport } from './accept/types.js';

/**
 * The human decision behind a criteria change (PORT-1): re-lock the
 * plan's acceptance criteria after drift, and journal
 * `criteria.accepted` so the enforcement cross-check recognizes the new
 * lock. Human-only by design — an agent that could re-define "done"
 * could make its own evidence meaningless.
 */
export async function acceptCriteriaChanges(
  opts: AcceptCriteriaOptions,
): Promise<Result<AcceptCriteriaReport>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;
  const covered = opts.actor.kind === 'kit' && decidesItself(opts.projectRoot, 'accept-changes');
  if (opts.actor.kind !== 'human' && !covered) return humanOnlyRefusal(opts.featureId);
  if (opts.actor.kind === 'kit' && !opts.preview) {
    const blockers = await acceptanceBlockers(opts.projectRoot, opts.featureId);
    const unsupported = await automaticRefusal(opts.projectRoot, 'accept-changes', opts.authorization, blockers);
    if (unsupported) return unsupported;
  }

  const stateRes = await loadAcceptState(opts.projectRoot, opts.featureId);
  if (!stateRes.ok) return stateRes;
  const state = stateRes.value;

  if (state.drift.length === 0 && state.journaledHash === state.existing.lockHash) {
    return noOpOutcome(state, opts.preview ?? false);
  }
  if (opts.preview) return previewOutcome(state);
  if (state.drift.length === 0) return repairAnchor(opts, state);
  return fullAcceptance(opts, state);
}
