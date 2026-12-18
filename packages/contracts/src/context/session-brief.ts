// packages/contracts/src/context/session-brief.ts
//
// Session-start brief (PORT-12, from the cursor-kit synthesis): the
// bounded machine-readable answer to "what should this session know
// before its first prompt?" Composed by core from the kit's own state
// (active feature runs + next actions, the last verification, the
// stop-gate record) and injected at session start by the host's
// SessionStart hook (classic command hook: its stdout becomes model
// context, per the official Claude Code hooks contract — unlike Stop,
// where plain text is ignored).
//
// Honest scope: everything here is DERIVED, advisory state the host
// may repeat at no risk. The brief never authorizes anything —
// nextInvocation is the same protocol answer `kit next` gives — and
// the composer reads only files the kit itself wrote.

import { z } from 'zod';
import { BriefLessonSchema } from '../learning/protected-lesson.js';
import { NextActionSchema } from '../workflow/next-action.js';

export const SESSION_BRIEF_SCHEMA_VERSION = 1 as const;

/** Bounds the brief's per-section entries (the message itself is capped in core). */
export const MAX_SESSION_RUNS = 5;
export const MAX_SESSION_LESSONS = 10;

/** One active feature run and its protocol answer. */
export const SessionRunSchema = z.object({
  featureId: z.string().min(1),
  /** The literal CLI invocation that executes the next action. */
  nextInvocation: z.string().min(1),
  /** Human-readable required action (e.g. 'task.red'). */
  requiredAction: z.string().min(1),
  /** The task in scope, when the action is task-scoped. */
  taskId: z.string().min(1).optional(),
  phase: z.enum(['red', 'green', 'refactor', 'baseline']).optional(),
  /** Questions the kit waits on a human to answer. */
  blockingQuestions: z.array(z.string()),
  /** Recovery feedback from the last rejected attempt, when still offered. */
  recoveryHint: NextActionSchema.shape.recoveryHint.optional(),
  /** Advisory lessons for the task's planned files (never authority). */
  advisoryLessons: NextActionSchema.shape.advisoryLessons,
});
export type SessionRun = z.infer<typeof SessionRunSchema>;

/** The stop-gate escalation state, when a record exists (PORT-2). */
export const SessionStopGateSchema = z.object({
  /** True when the last recorded attempt PASSED all checks. */
  passed: z.boolean(),
  attempts: z.number().int().positive(),
  at: z.string().min(1),
  /** Present when the record carried a progress verdict. */
  progress: z.enum(['first', 'progress', 'stuck', 'regressed']).nullable(),
});
export type SessionStopGate = z.infer<typeof SessionStopGateSchema>;

export const SessionBriefSchema = z.object({
  schemaVersion: z.literal(SESSION_BRIEF_SCHEMA_VERSION),
  project: z.object({
    name: z.string().min(1),
    stacks: z.array(z.string()),
  }),
  /** Active feature runs, at most MAX_SESSION_RUNS, newest first. */
  runs: z.array(SessionRunSchema),
  /** The last `kit verify` report, when one is recorded. */
  verification: z
    .object({
      status: z.enum(['passed', 'failed', 'blocked']),
      recordedAt: z.string().min(1),
    })
    .nullable(),
  /** The stop-gate attempt record, when one exists. */
  stopGate: SessionStopGateSchema.nullable(),
  /**
   * Active protected lessons (PORT-6, ADR-0038): human-activated
   * corrections, severest first, at most MAX_ACTIVE_LESSONS_IN_BRIEF.
   * Proposed lessons never appear here.
   */
  lessons: z.array(BriefLessonSchema),
  /**
   * The tuning nudge (PORT-7, ADR-0039): proposals waiting on a human
   * decision, and the applied change awaiting evaluation (the cursor
   * kit's tuning-due nudge, from the kit's own proposal store). Empty
   * when the loop is idle — nothing is fabricated.
   */
  tuning: z.object({
    /** Proposed, awaiting a human apply/reject. */
    pending: z.array(z.object({ id: z.string().min(1), title: z.string().min(1) })),
    /** The applied change awaiting evaluation (at most one, by design). */
    applied: z
      .object({
        id: z.string().min(1),
        title: z.string().min(1),
        metric: z.string().min(1),
        appliedAt: z.string().min(1),
      })
      .nullable(),
  }),
  /** Non-fatal composition notes (e.g. a corrupted run skipped). */
  notes: z.array(z.string()),
});
export type SessionBrief = z.infer<typeof SessionBriefSchema>;
