// packages/contracts/src/planning/criteria-lock.ts
//
// Acceptance-criteria hash lock (PORT-1 of the cursor-kit synthesis;
// ADR-0033).
//
// The plan's acceptanceCriteria are the definition of done that phase
// evidence is recorded against — but nothing before this schema bound
// the two together: the plan file was freely editable, so a later ticket
// could silently redefine what "green" means while the run kept
// collecting evidence. cursor-sdlc-kit hash-locks its acceptance gates
// at grooming; the portable equivalent here is a committed
// `criteria-lock.json` beside the plan, written once at
// `kit feature <id> start`, per-task SHA-256 over the canonical
// serialization of each task's criteria. Phase and finalize verification
// compare the plan against the lock; drift refuses until a human
// re-locks with `kit accept-changes`.
//
// The lock stores the criteria TEXT, not just the hash: the hash proves
// integrity across kit operations, and the text lets `kit accept-changes
// --preview` show the human a line-rendered diff of what actually
// changed — a human cannot be expected to adjudicate between two opaque
// digests.

import { z } from 'zod';
import { JournalActorSchema } from '../observer/journal.js';

export const CRITERIA_LOCK_SCHEMA_VERSION = 1 as const;

/** SHA-256 hex digest: 64 lowercase hex characters. */
const Hash64Schema = z.string().regex(/^[0-9a-f]{64}$/, 'expected 64 lowercase hex chars');

export const CriteriaLockEntrySchema = z.object({
  taskId: z.string().min(1),
  /** The locked criteria text — order matters, it is part of the hash. */
  criteria: z.array(z.string().min(1)).min(1),
  /** SHA-256 over the canonical serialization of this criteria array. */
  criteriaHash: Hash64Schema,
});
export type CriteriaLockEntry = z.infer<typeof CriteriaLockEntrySchema>;

export const CriteriaLockSchema = z.object({
  schemaVersion: z.literal(CRITERIA_LOCK_SCHEMA_VERSION),
  featureId: z.string().min(1),
  /** ISO 8601 timestamp of the last (re)lock. */
  lockedAt: z.string().min(1),
  /** Who (re)locked — initial locks record the starting actor; re-locks are human-only. */
  lockedBy: JournalActorSchema,
  entries: z.array(CriteriaLockEntrySchema).min(1),
  /** SHA-256 over the canonical serialization of {featureId, entries}. */
  lockHash: Hash64Schema,
});
export type CriteriaLock = z.infer<typeof CriteriaLockSchema>;

/**
 * How a task's criteria drifted from the lock. `task-added` and
 * `task-removed` are drift too: the gate set is frozen when the run
 * starts, so a plan that gains or loses tasks is a different plan.
 */
export const CriteriaDriftKindSchema = z.enum([
  'criteria-changed',
  'task-added',
  'task-removed',
]);
export type CriteriaDriftKind = z.infer<typeof CriteriaDriftKindSchema>;

export interface CriteriaDrift {
  readonly taskId: string;
  readonly kind: CriteriaDriftKind;
}
