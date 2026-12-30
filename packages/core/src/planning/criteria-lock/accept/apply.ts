// packages/core/src/planning/criteria-lock/accept/apply.ts
//
// The two writing outcomes: repair the journal anchor, or re-lock and journal the acceptance.

import type { Result } from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent } from '../../../workflows/journal.js';
import { writeCriteriaLock } from '../io.js';
import { lastJournaledLockHash } from '../journal-anchor.js';
import { buildCriteriaLock } from '../model.js';
import { reportFor } from './outcome.js';
import { acceptanceNotPersisted, anchorNotPersisted } from './refusals.js';
import type { AcceptCriteriaOptions, AcceptCriteriaReport, AcceptState } from './types.js';

/**
 * Repair path: the lock already matches the plan; only the journal anchor
 * is missing (start journaled unreliably, or a pre-locking run adopting
 * this mechanism). Same lock, anchor appended.
 */
export async function repairAnchor(
  opts: AcceptCriteriaOptions,
  state: AcceptState,
): Promise<Result<AcceptCriteriaReport>> {
  const appended = await appendJournalEvent(opts.projectRoot, {
    featureId: state.featureId,
    kind: 'criteria.accepted',
    actor: opts.actor,
    payload: { previousLockHash: null, lockHash: state.existing.lockHash, drift: [], repaired: true, authorization: opts.authorization ?? null },
  });
  if (!appended.ok) return appended;
  const readBack = await lastJournaledLockHash(opts.projectRoot, state.featureId);
  if (readBack !== state.existing.lockHash) return anchorNotPersisted(state.featureId);
  return reportFor(state, {
    previousLockHash: state.existing.lockHash,
    lockHash: state.existing.lockHash,
    preview: false,
    noOp: false,
    anchorRepaired: true,
  });
}

/**
 * Full acceptance: new lock over the current plan, then journal, then
 * verify the journal durably recorded it — the enforcement cross-check
 * would otherwise refuse the lock this acceptance just wrote.
 */
export async function fullAcceptance(
  opts: AcceptCriteriaOptions,
  state: AcceptState,
): Promise<Result<AcceptCriteriaReport>> {
  const lockedBy = { kind: opts.actor.kind === 'kit' ? ('kit' as const) : ('human' as const) };
  const newLock = buildCriteriaLock(state.featureId, state.plan, lockedBy);
  const written = await writeCriteriaLock(opts.projectRoot, newLock);
  if (!written.ok) return written;
  const appended = await appendJournalEvent(opts.projectRoot, {
    featureId: state.featureId,
    kind: 'criteria.accepted',
    actor: opts.actor,
    payload: {
      previousLockHash: state.existing.lockHash,
      lockHash: newLock.lockHash,
      drift: state.drift.map((d) => ({ taskId: d.taskId, kind: d.kind })),
      authorization: opts.authorization ?? null,
    },
  });
  if (!appended.ok) return appended;
  const readBack = await lastJournaledLockHash(opts.projectRoot, state.featureId);
  if (readBack !== newLock.lockHash) return acceptanceNotPersisted(state.featureId);
  return reportFor(state, {
    previousLockHash: state.existing.lockHash,
    lockHash: newLock.lockHash,
    preview: false,
    noOp: false,
    anchorRepaired: false,
  });
}
