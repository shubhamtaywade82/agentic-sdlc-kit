// packages/core/src/planning/criteria-lock/model.ts
//
// The lock's data model: the hashes that bind each task's criteria and the
// whole entry set, and the construction of a lock from a plan. A lock whose
// stored lockHash does not cover its entries was edited after it was written.

import { createHash } from 'node:crypto';
import type {
  CriteriaLock,
  CriteriaLockEntry,
  ImplementationPlan,
  JournalActor,
} from '@agentic-sdlc-kit/contracts';
import { canonicalize } from '../../workflows/journal.js';

/** SHA-256 over the canonical serialization of one task's criteria array. */
export function criteriaHashOf(criteria: readonly string[]): string {
  return createHash('sha256').update(canonicalize([...criteria]), 'utf8').digest('hex');
}

/** SHA-256 over the canonical serialization of {featureId, entries}. */
export function lockHashOf(
  featureId: string,
  entries: readonly CriteriaLockEntry[],
): string {
  return createHash('sha256').update(canonicalize({ featureId, entries }), 'utf8').digest('hex');
}

/** True when the lock's own hash does not cover its entries: the file was edited after it was written. */
export function isInconsistent(lock: CriteriaLock): boolean {
  return lockHashOf(lock.featureId, lock.entries) !== lock.lockHash;
}

/**
 * Build a lock covering every task of the plan. The entry order is the
 * plan's task order — the lock covers the gate SET, and a plan whose
 * tasks are reordered is a plan that changed.
 */
export function buildCriteriaLock(
  featureId: string,
  plan: ImplementationPlan,
  lockedBy: JournalActor,
  lockedAt = new Date().toISOString(),
): CriteriaLock {
  const entries = plan.tasks.map((t) => ({
    taskId: t.id,
    criteria: [...t.acceptanceCriteria],
    criteriaHash: criteriaHashOf(t.acceptanceCriteria),
  }));
  return {
    schemaVersion: 1,
    featureId,
    lockedAt,
    lockedBy,
    entries,
    lockHash: lockHashOf(featureId, entries),
  };
}
