// packages/core/src/planning/criteria-lock.ts
//
// Acceptance-criteria hash lock: read, write, enforce, and re-lock with a
// human decision (PORT-1 of the cursor-kit synthesis; ADR-0033).
//
// The lock is a committed `docs/plans/<featureId>/criteria-lock.json`
// written once at `kit feature <id> start` (grooming): one entry per
// task, SHA-256 over the canonical serialization of that task's
// acceptanceCriteria, plus a lockHash covering the whole entry set.
//
// Enforcement (`enforceCriteriaLock`) runs at every TDD phase, at
// strength, at finalize, and in `kit validate-plan`; it refuses when:
//   - the lock no longer exists although the journal recorded one
//     (deleted mid-run),
//   - the lock's own lockHash does not match its entries (edited file),
//   - the plan drifted from the lock (criteria changed, tasks added or
//     removed),
//   - the lock's hash is not the one the journal last recorded
//     (rewritten without a human `kit accept-changes` decision).
//
// Re-locking is a HUMAN decision: `acceptCriteriaChanges` refuses any
// agent-declared actor, renders the criteria diff for the human, writes
// the new lock, and only returns ok after the journal durably recorded
// the acceptance (`criteria.accepted`) — the enforcement cross-check
// would otherwise refuse the very lock that was just accepted.
//
// Honest limits (ADR-0033 §limits): the hashes are unkeyed, so an
// attacker with file write access could recompute them — but a coherent
// rewrite must also re-chain the journal and its persisted tail anchor
// (the same defense-in-depth stack as WF-01), and `kit journal
// --verify` exposes the splice. Runs started before this mechanism
// (no lock, no journal anchor for one) load unchanged — legacy
// tolerance, never silent: the ADR names the condition.
//
// Module layout (`planning/criteria-lock/`): model (hashes, build),
// paths, io (read/write), drift, journal-anchor, refusals, enforce (the
// gates), accept (the human decision). This file is the stable entry point.

export {
  buildCriteriaLock,
  criteriaHashOf,
  lockHashOf,
} from './criteria-lock/model.js';
export { criteriaLockPath, criteriaLockPathInDir } from './criteria-lock/paths.js';
export { readCriteriaLock, writeCriteriaLock } from './criteria-lock/io.js';
export {
  criteriaDiffLines,
  criteriaDriftReport,
  describeCriteriaDrift,
  driftBetween,
} from './criteria-lock/drift.js';
export {
  checkPlanDirCriteriaLock,
  enforceCriteriaLock,
  ensureCriteriaLock,
} from './criteria-lock/enforce.js';
export type { CriteriaLockCheck } from './criteria-lock/enforce.js';
export { acceptCriteriaChanges } from './criteria-lock/accept.js';
export type { AcceptCriteriaOptions, AcceptCriteriaReport } from './criteria-lock/accept.js';
