// packages/core/src/planning/criteria-lock/enforce.ts
//
// The gates that decide whether a lock may be trusted:
//   - enforceCriteriaLock: every TDD phase, strength, finalize. Cross-checks
//     the journal's anchor.
//   - checkPlanDirCriteriaLock: `kit validate-plan` on an arbitrary plan path.
//     No journal cross-check: validate-plan is a read-only audit.
//   - ensureCriteriaLock: grooming (`kit feature start`). Creates the lock when
//     none exists, otherwise hands back the existing one after the same checks.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  CriteriaDrift,
  CriteriaLock,
  ImplementationPlan,
  JournalActor,
  Result,
} from '@agentic-sdlc-kit/contracts';
import { readCriteriaLock, readLockFile, writeCriteriaLock } from './io.js';
import { buildCriteriaLock, isInconsistent } from './model.js';
import { criteriaLockPathInDir } from './paths.js';
import { driftBetween } from './drift.js';
import { lastJournaledLockHash } from './journal-anchor.js';
import {
  driftRefused,
  driftRefusedAtGrooming,
  inconsistentLock,
  lockMissingRefusal,
  rewrittenWithoutAcceptance,
} from './refusals.js';

export interface CriteriaLockCheck {
  /** `locked` when a readable lock exists; `unlocked` for absent (legacy or pre-start). */
  readonly status: 'locked' | 'unlocked';
  readonly lock: CriteriaLock | null;
  readonly drift: readonly CriteriaDrift[];
}

function unlockedCheck(): Result<CriteriaLockCheck> {
  return { ok: true, value: { status: 'unlocked', lock: null, drift: [] } };
}

function lockedCheck(lock: CriteriaLock): Result<CriteriaLockCheck> {
  return { ok: true, value: { status: 'locked', lock, drift: [] } };
}

/**
 * No lock on disk. A lock the journal recorded was deleted mid-run; with no
 * journal anchor this is the documented legacy case.
 */
function absentLockVerdict(
  featureId: string,
  journaledHash: string | undefined,
): Result<CriteriaLockCheck> {
  if (journaledHash !== undefined) return lockMissingRefusal(featureId);
  // Legacy: this feature was started before criteria locking existed
  // (or the plan was never started). Nothing was ever locked; there is
  // nothing to enforce — a new run locks at `start`.
  return unlockedCheck();
}

/** A lock on disk: internal consistency, then drift, then the journal cross-check. */
function judgeLock(
  featureId: string,
  lock: CriteriaLock,
  plan: ImplementationPlan,
  journaledHash: string | undefined,
): Result<CriteriaLockCheck> {
  if (isInconsistent(lock)) return inconsistentLock(featureId);
  const drift = driftBetween(lock, plan);
  if (drift.length > 0) return driftRefused(featureId, drift);
  if (journaledHash !== undefined && journaledHash !== lock.lockHash) {
    return rewrittenWithoutAcceptance(featureId);
  }
  return lockedCheck(lock);
}

/**
 * The full gate: fail closed on every way a lock and a plan can
 * disagree, tolerate only the documented legacy case (no lock, no
 * journal anchor for one). Called at each TDD phase, at strength, at
 * finalize, and by `kit validate-plan`.
 */
export async function enforceCriteriaLock(
  projectRoot: string,
  featureId: string,
  plan: ImplementationPlan,
): Promise<Result<CriteriaLockCheck>> {
  const read = await readCriteriaLock(projectRoot, featureId);
  if (!read.ok) return read;
  const journaledHash = await lastJournaledLockHash(projectRoot, featureId);
  const lock = read.value;
  if (lock === null) return absentLockVerdict(featureId, journaledHash);
  return judgeLock(featureId, lock, plan, journaledHash);
}

/** A plan FILE sits beside its lock, so the lock lives in the file's directory. */
async function planDirOf(planDirOrFile: string): Promise<string> {
  try {
    const stat = await fs.stat(planDirOrFile);
    return stat.isDirectory() ? planDirOrFile : path.dirname(planDirOrFile);
  } catch {
    // A path that does not exist has no lock beside it; loadPlan is the
    // authority for missing plans.
    return planDirOrFile;
  }
}

/**
 * Same gate as `enforceCriteriaLock`, but beside a plan directory —
 * for `kit validate-plan`, which may target a path other than
 * `<root>/docs/plans/<featureId>`. Accepts the plan DIRECTORY or the
 * plan FILE (the lock sits beside the plan either way).
 * `unlocked` when no lock sits beside the plan (nothing to verify,
 * never an error).
 */
export async function checkPlanDirCriteriaLock(
  planDirOrFile: string,
  plan: ImplementationPlan,
): Promise<Result<CriteriaLockCheck>> {
  const planDir = await planDirOf(planDirOrFile);
  const read = await readLockFile(criteriaLockPathInDir(planDir));
  if (!read.ok) return read;
  const lock = read.value;
  if (lock === null) return unlockedCheck();
  if (isInconsistent(lock)) return inconsistentLock(plan.featureId);
  const drift = driftBetween(lock, plan);
  if (drift.length > 0) return driftRefused(plan.featureId, drift);
  return lockedCheck(lock);
}

/**
 * Checks applied to a lock that already exists at grooming: consistency,
 * then drift (refused as a grooming variant), then the journal anchor.
 */
async function reuseLock(
  projectRoot: string,
  featureId: string,
  plan: ImplementationPlan,
  lock: CriteriaLock,
): Promise<Result<{ lock: CriteriaLock; created: boolean }>> {
  if (isInconsistent(lock)) return inconsistentLock(featureId);
  const drift = driftBetween(lock, plan);
  if (drift.length > 0) return driftRefusedAtGrooming(featureId, drift);
  const journaledHash = await lastJournaledLockHash(projectRoot, featureId);
  if (journaledHash !== undefined && journaledHash !== lock.lockHash) {
    return rewrittenWithoutAcceptance(featureId);
  }
  return { ok: true, value: { lock, created: false } };
}

/**
 * Grooming: create the lock when none exists (idempotent), or hand back
 * the existing one — refusing first if the plan drifted from it, so a
 * deleted run state cannot launder a mid-flight criteria edit through a
 * fresh `start`. A lock the journal never recorded also refuses here:
 * `start` is not `accept-changes`, and an unjournaled lock is exactly
 * the rewrite that only a human may perform.
 */
export async function ensureCriteriaLock(
  projectRoot: string,
  featureId: string,
  plan: ImplementationPlan,
  actor: JournalActor,
): Promise<Result<{ lock: CriteriaLock; created: boolean }>> {
  const read = await readCriteriaLock(projectRoot, featureId);
  if (!read.ok) return read;
  const existing = read.value;
  if (existing !== null) return reuseLock(projectRoot, featureId, plan, existing);
  const lock = buildCriteriaLock(featureId, plan, actor);
  const written = await writeCriteriaLock(projectRoot, lock);
  if (!written.ok) return written;
  return { ok: true, value: { lock, created: true } };
}
