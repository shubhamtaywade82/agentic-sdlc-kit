// packages/contracts/src/observer/journal.ts
//
// Hash-chained execution journal (ADR-0021 §3).
//
// The feature run state (.ai-kit/state/feature-runs/<featureId>.json)
// is the handoff boundary; the journal is the EXECUTED RECORD: an
// append-only, tamper-evident, per-run event log at
// .ai-kit/journal/feature-runs/<featureId>.jsonl.
//
// Chain rule: every event carries `prevHash` (the `hash` of the
// previous event; the literal string 'GENESIS' for seq 0) and `hash`
// (SHA-256 over the canonical serialization of the event without its
// `hash` field). `kit journal <featureId> --verify` recomputes the
// chain and fails on any gap, reordering, or mutation.
//
// Honest limits (ADR-0021 §3.4):
//   - Modification, insertion, and reordering of recorded events are
//     DETECTABLE. Tail truncation is NOT detectable from the journal
//     alone — a truncated file is still a valid chain. Anchoring (e.g.
//     recording the final hash in the run report or an external system)
//     is the follow-up; the journal never claims more than it proves.
//   - The journal is observability, never authority: an event never
//     authorizes anything and cannot substitute for evidence records.
//     Journal write failures never block the workflow (the run-observer
//     invariant: telemetry must not block the chain).
//   - `payload` carries redacted, bounded strings only — the same
//     redaction policy and excerpt bound as phase evidence.

import { z } from 'zod';

export const JOURNAL_SCHEMA_VERSION = 1 as const;

/** Semantic events in the life of a feature run. */
export const JournalEventKindSchema = z.enum([
  /** `kit feature <id> start` created the run state. */
  'workflow.started',
  /** A phase attempt satisfied its invariant and advanced the task. */
  'phase.recorded',
  /** A phase attempt was recorded but did NOT advance (e.g. Red failed with a non-assertion classification). */
  'phase.rejected',
  /** A phase attempt ran and violated its invariant (e.g. Green failed). */
  'phase.failed',
  /**
   * A test-strength (mutation) run completed for a task (ADR-0022).
   * `payload.status` is 'passed' | 'failed' | 'incomplete'.
   */
  'strength.recorded',
  /** Final verification completed. `payload.status` is 'passed' | 'failed'. */
  'workflow.finalized',
  /** The kit offered the host an action (`kit next`). Recorded when the offer changes. Trace only: never a verdict. */
  'next.offered',
  /** An engineering-memory entry changed lifecycle state on a hold-out bench delta (ADR-0030, issue #47). */
  'memory.graduation',
  /** First-class code review lifecycle events. */
  'review.started',
  'review.collected',
  'review.analyzed',
  'review.resolved',
  'review.finalized',
  /**
   * A human approved an exception to the Red requirement for a task
   * (SPEC §7.6). `payload.approvedBy` / `payload.reason` carry the
   * authorization; the chain audit reads the state, the journal proves
   * the approval happened.
   */
  'red.exception',
  /**
   * `kit feature <id> start` locked the plan's acceptance criteria
   * (PORT-1). `payload.lockHash` is the lock's own hash; the phase and
   * finalize gates refuse a lock whose hash the journal never recorded.
   */
  'criteria.locked',
  /**
   * A human accepted deliberately changed acceptance criteria via
   * `kit accept-changes` and re-locked them (PORT-1). Carries
   * `payload.previousLockHash` and the new `payload.lockHash`.
   */
  'criteria.accepted',
  /**
   * `kit feature <id> start` pinned the plan directory, the spec directory and the project profile
   * (B-01). `payload.digests` holds `{plan, spec, profile}`; every phase gate recomputes them and
   * refuses a change until a human accepts it.
   */
  'control.pinned',
  /**
   * A human accepted a change to the pinned plan, spec or profile via `kit accept-changes` (B-01).
   * Carries `payload.previous` (the digests it replaces, or null for a legacy run), `payload.digests`
   * (the new baseline) and `payload.changed` (the artifact names that moved).
   */
  'control.accepted',
  /**
   * A human activated a proposed lesson (PORT-6, ADR-0038): from now on
   * it is injected into new sessions. Carries `payload.lessonId`,
   * `payload.from`, `payload.to`, `payload.by`.
   */
  'lesson.activated',
  /**
   * A human encoded an active lesson into a real artifact (PORT-6,
   * ADR-0038): the artifact now carries it, injection stops. Carries
   * `payload.lessonId`, `payload.from`, `payload.to`, `payload.by`,
   * `payload.encodedRef`.
   */
  'lesson.encoded',
  /**
   * A human rejected a proposed or active lesson (PORT-6, ADR-0038):
   * it never becomes guidance. Carries `payload.lessonId`,
   * `payload.from`, `payload.to`, `payload.by`, `payload.reason`.
   */
  'lesson.rejected',
  /**
   * A human decided a tuning proposal (PORT-7, ADR-0039):
   * `tuning.applied` (carries `payload.proposalId`, `payload.by`,
   * `payload.ref`, `payload.baseline`), `tuning.rejected`
   * (`payload.proposalId`, `payload.by`, `payload.reason`),
   * `tuning.kept` and `tuning.reverted` (`payload.proposalId`,
   * `payload.by`). The journal is the tamper-evident tuning history.
   */
  'tuning.applied',
  'tuning.rejected',
  'tuning.kept',
  'tuning.reverted',
  /**
   * Kit issued a completion verdict for a task (TK-01): `payload.verdictDigest`
   * is completionVerdictDigest() of the verdict's claims and `payload.outcome`
   * is 'pass' | 'fail'. The signed verdict names this event by seq and hash;
   * verifyCompletionVerdict() refuses a verdict whose entry is missing,
   * different, or followed by later work on the task.
   */
  'completion.verdict',
]);
export type JournalEventKind = z.infer<typeof JournalEventKindSchema>;

/**
 * Who invoked the kit. The kit CANNOT infer agent vs. human at the CLI
 * boundary — a host declares itself (`--host <id>` or KIT_HOST env) and
 * the kit records the declaration, defaulting to 'human'. An undeclared
 * agent is recorded honestly as what the kit observed, not what it
 * guessed.
 */
export const JournalActorSchema = z.object({
  kind: z.enum(['agent', 'human', 'kit']),
  /** Declared host id (e.g. 'claude-code', 'cursor', 'agy', 'github-actions'). */
  host: z.string().min(1).optional(),
});
export type JournalActor = z.infer<typeof JournalActorSchema>;

/** SHA-256 hex digest (64 lowercase hex chars) or the GENESIS sentinel. */
const HashSchema = z.string().regex(/^(GENESIS|[0-9a-f]{64})$/, 'expected 64 hex chars or GENESIS');

export const JournalEventSchema = z.object({
  schemaVersion: z.literal(JOURNAL_SCHEMA_VERSION),
  /** 0-based position in the chain; strictly increasing, no gaps. */
  seq: z.number().int().nonnegative(),
  /** ISO 8601 timestamp. */
  ts: z.string().min(1),
  /** The feature run this event belongs to (run id == feature id). */
  featureId: z.string().min(1),
  /** Target task, when the event is task-scoped. */
  taskId: z.string().optional(),
  kind: JournalEventKindSchema,
  actor: JournalActorSchema,
  /** Redacted, bounded event detail (evidence excerpts, statuses). */
  payload: z.record(z.string(), z.unknown()),
  /** Hash of the previous event ('GENESIS' for seq 0). */
  prevHash: HashSchema,
  /** SHA-256 over the canonical serialization of this event without `hash`. */
  hash: HashSchema.refine((h) => h !== 'GENESIS', 'the GENESIS sentinel is only valid as prevHash'),
});
export type JournalEvent = z.infer<typeof JournalEventSchema>;
