// packages/core/src/planning/criteria-lock/accept.ts
//
// The human decision behind a criteria change (PORT-1): re-lock the plan's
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

import path from 'node:path';
import {
  Errors,
  type CriteriaDrift,
  type CriteriaLock,
  type ImplementationPlan,
  type JournalActor,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent } from '../../workflows/journal.js';
import { validateFeatureId } from '../../workflows/tdd-run-store.js';
import { loadPlan } from '../parser.js';
import { criteriaDriftReport, driftBetween } from './drift.js';
import { readCriteriaLock, writeCriteriaLock } from './io.js';
import { lastJournaledLockHash } from './journal-anchor.js';
import { buildCriteriaLock } from './model.js';

export interface AcceptCriteriaOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  /** The DECLARED actor (ADR-0021); anything other than human refuses. */
  readonly actor: JournalActor;
  /** Render the diff and verify preconditions without re-locking. */
  readonly preview?: boolean;
  /** Host-attested authorization metadata (Workstream B). Recorded in the audit trail; not used as authorization. */
  readonly authorization?: {
    readonly mechanism: string;
    readonly trustLevel: string;
    readonly requestId: string;
    readonly outcome: string;
  };
}

export interface AcceptCriteriaReport {
  readonly featureId: string;
  /** The drift being accepted (empty when the lock already matches). */
  readonly drift: readonly CriteriaDrift[];
  /** Human-readable drift + criteria diff lines, ready to print. */
  readonly report: readonly string[];
  /** Hash of the lock being replaced; null when none could be read. */
  readonly previousLockHash: string | null;
  /** Hash of the lock written by this acceptance; null in preview mode. */
  readonly lockHash: string | null;
  readonly preview: boolean;
  /** True when nothing needed to change (no drift, anchor consistent). */
  readonly noOp: boolean;
  /** Repair note when only the journal anchor was missing (no re-lock). */
  readonly anchorRepaired: boolean;
}

/** What an acceptance decides over: the plan, the lock on disk, the anchor, and the drift between them. */
interface AcceptState {
  readonly featureId: string;
  readonly plan: ImplementationPlan;
  readonly existing: CriteriaLock;
  readonly journaledHash: string | undefined;
  readonly drift: CriteriaDrift[];
  readonly report: string[];
}

/** The outcome fields of a report. */
interface AcceptOutcome {
  readonly previousLockHash: string | null;
  readonly lockHash: string | null;
  readonly preview: boolean;
  readonly noOp: boolean;
  readonly anchorRepaired: boolean;
}

function humanOnlyRefusal(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `kit accept-changes ${featureId} is a human-only decision (ADR-0033): ` +
        `re-defining a run's acceptance criteria is exactly the authority the kit ` +
        `withholds from agents, because evidence recorded against criteria the ` +
        `agent itself wrote proves nothing. Run it from a human terminal ` +
        `(without --host or KIT_HOST set).`,
    ),
  };
}

/** The plan loaded for a feature must carry that feature's id; a mismatch means the wrong plan was loaded. */
async function loadPlanFor(
  projectRoot: string,
  featureId: string,
): Promise<Result<ImplementationPlan>> {
  const planDir = path.join(projectRoot, 'docs', 'plans', featureId);
  const planRes = await loadPlan(planDir);
  if (!planRes.ok) return planRes;
  const plan = planRes.value.plan;
  if (plan.featureId !== featureId) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Plan featureId '${plan.featureId}' does not match requested feature ` +
          `'${featureId}' (loaded from ${planDir}).`,
      ),
    };
  }
  return { ok: true, value: plan };
}

/** No lock at all: grooming owns the initial lock (`kit feature start`); there is nothing for a human to accept. */
function nothingToAccept(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `Nothing to accept for ${featureId}: no criteria lock exists. ` +
        `Criteria are locked when the run starts: \`kit feature ${featureId} start\`.`,
    ),
  };
}

/** Loads plan, lock, anchor and drift, in that order. */
async function loadAcceptState(
  projectRoot: string,
  featureId: string,
): Promise<Result<AcceptState>> {
  const planRes = await loadPlanFor(projectRoot, featureId);
  if (!planRes.ok) return planRes;
  const read = await readCriteriaLock(projectRoot, featureId);
  if (!read.ok) return read;
  const existing = read.value;
  if (existing === null) return nothingToAccept(featureId);
  const plan = planRes.value;
  const journaledHash = await lastJournaledLockHash(projectRoot, featureId);
  return {
    ok: true,
    value: {
      featureId,
      plan,
      existing,
      journaledHash,
      drift: driftBetween(existing, plan),
      report: criteriaDriftReport(existing, plan),
    },
  };
}

/** Fields are written in the order the --json output prints them; do not reorder. */
function reportFor(state: AcceptState, outcome: AcceptOutcome): Result<AcceptCriteriaReport> {
  return {
    ok: true,
    value: {
      featureId: state.featureId,
      drift: state.drift,
      report: state.report,
      previousLockHash: outcome.previousLockHash,
      lockHash: outcome.lockHash,
      preview: outcome.preview,
      noOp: outcome.noOp,
      anchorRepaired: outcome.anchorRepaired,
    },
  };
}

/** Consistent lock, journal anchor already recorded: nothing to do. */
function noOpOutcome(state: AcceptState, preview: boolean): Result<AcceptCriteriaReport> {
  return reportFor(state, {
    previousLockHash: state.existing.lockHash,
    lockHash: state.existing.lockHash,
    preview,
    noOp: true,
    anchorRepaired: false,
  });
}

/** Preview: report the hash a real acceptance would write, without writing. */
function previewOutcome(state: AcceptState): Result<AcceptCriteriaReport> {
  const wouldLock = buildCriteriaLock(state.featureId, state.plan, { kind: 'human' });
  return reportFor(state, {
    previousLockHash: state.existing.lockHash,
    lockHash: wouldLock.lockHash,
    preview: true,
    noOp: false,
    anchorRepaired: false,
  });
}

function anchorNotPersisted(featureId: string): Result<never> {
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

function acceptanceNotPersisted(featureId: string): Result<never> {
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

/**
 * Repair path: the lock already matches the plan; only the journal anchor
 * is missing (start journaled unreliably, or a pre-locking run adopting
 * this mechanism). Same lock, anchor appended.
 */
async function repairAnchor(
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
async function fullAcceptance(
  opts: AcceptCriteriaOptions,
  state: AcceptState,
): Promise<Result<AcceptCriteriaReport>> {
  const newLock = buildCriteriaLock(state.featureId, state.plan, { kind: 'human' });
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
  if (opts.actor.kind !== 'human') return humanOnlyRefusal(opts.featureId);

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
