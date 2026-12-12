// packages/contracts/src/learning/protected-lesson.ts
//
// Protected lesson lifecycle (PORT-6, from the cursor-kit synthesis;
// ADR-0038). A lesson is a correction a run learned the hard way, and
// the lifecycle is the trust boundary around it:
//
//   proposed ──(human activate)──▶ active ──(human encode)──▶ encoded
//      │                             │
//      └──────(human reject)─────────┴────▶ rejected
//
// - ONLY 'active' lessons are injected into new sessions (the
//   session brief, ADR-0035). 'proposed' lessons never influence
//   behavior: an agent can observe a mistake and write it down, but
//   only a human decides it becomes guidance.
// - Every human decision is appended to decisions.jsonl FIRST; a
//   lesson whose file says 'active' with no recorded decision is
//   FORGED (an agent edit) and is ignored everywhere (injection,
//   index) with a warning — the file is the claim, the trail is the
//   proof.
// - 'encoded' means the lesson's text now lives in a real artifact
//   (a constitution rule, a skill, a hook, a config); encodedRef
//   names it. An encoded lesson stops being injected: the artifact
//   carries it now.
// - Agents may create ('new'), add recurrences ('recur'), list, and
//   index. Activation, encoding, and rejection are human-only
//   (ADR-0021 declared actor; the CLI refuses agent hosts).

import { z } from 'zod';

export const PROTECTED_LESSON_SCHEMA_VERSION = 1 as const;

export const LessonStatusSchema = z.enum(['proposed', 'active', 'encoded', 'rejected']);
export type LessonStatus = z.infer<typeof LessonStatusSchema>;

/** Where the correction should eventually be encoded. */
export const LessonTargetSchema = z.enum([
  'rule',
  'skill',
  'subagent',
  'hook',
  'mcp',
  'spec',
  'config',
  'process',
]);
export type LessonTarget = z.infer<typeof LessonTargetSchema>;

export const LessonSeveritySchema = z.enum(['low', 'medium', 'high']);
export type LessonSeverity = z.infer<typeof LessonSeveritySchema>;

/** The front matter of one lesson file (.ai-kit/learning/lessons/L-*.md). */
export const ProtectedLessonSchema = z.object({
  schemaVersion: z.literal(PROTECTED_LESSON_SCHEMA_VERSION),
  id: z.string().regex(/^L-\d{8}-\d{3}$/),
  title: z.string().min(1),
  /** The story/feature the lesson came from ('unscoped' for cross-cutting). */
  story: z.string().min(1),
  target: LessonTargetSchema,
  severity: LessonSeveritySchema,
  status: LessonStatusSchema,
  /** Times the same mistake was observed; drives promotion candidates. */
  recurrences: z.number().int().positive(),
  /** ISO date the lesson was created. */
  createdAt: z.string().min(1),
  /** ISO date of the last recurrence. */
  lastSeen: z.string().min(1),
  /** Free-form retrieval hints, comma-separated in the file. */
  tags: z.array(z.string()).default([]),
  /** Human who activated/encoded/rejected, set with the status change. */
  decidedBy: z.string().min(1).optional(),
  /** ISO date of the decision, set with the status change. */
  decidedAt: z.string().min(1).optional(),
  /** The artifact that now carries this lesson (encoded only). */
  encodedRef: z.string().min(1).optional(),
  /** Why the lesson was refused (rejected only). */
  rejectReason: z.string().min(1).optional(),
});
export type ProtectedLesson = z.infer<typeof ProtectedLessonSchema>;

/** One line of decisions.jsonl: the durable proof of a human decision. */
export const LessonDecisionSchema = z.object({
  id: z.string().regex(/^L-\d{8}-\d{3}$/),
  /** The decision's resulting status; 'proposed' records a reset to proposed. */
  status: LessonStatusSchema,
  /** The declared actor; only 'human' decisions are proof. */
  by: z.enum(['human', 'agent', 'kit']),
  /** ISO date. */
  at: z.string().min(1),
});
export type LessonDecision = z.infer<typeof LessonDecisionSchema>;

/** Bounding constants (the injection payload is a budget, ADR-0035 §3). */
export const MAX_ACTIVE_LESSONS_IN_BRIEF = 15;
/** A lesson recurs at least this many times before it is a promotion candidate. */
export const PROMOTE_AFTER_RECURRENCES = 2;

/** One active lesson as the session brief carries it. */
export const BriefLessonSchema = z.object({
  id: z.string().regex(/^L-\d{8}-\d{3}$/),
  severity: LessonSeveritySchema,
  /** The correction line: one imperative, checkable instruction. */
  summary: z.string().min(1),
});
export type BriefLesson = z.infer<typeof BriefLessonSchema>;
