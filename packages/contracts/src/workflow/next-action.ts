// packages/contracts/src/workflow/next-action.ts
//
// Host-driven agent protocol (ADR-0021): the `kit next` primitive.
//
// Tier C hosts (Cursor, AGY, CI, any terminal-capable agent) drive the
// kit through the CLI rather than being driven by it (that is the
// ADR-0019 provider direction). `kit next --json` is their ONLY required
// entry point: a bounded, machine-readable answer to "what is the next
// action, against what target, under which constraints?".
//
// Protocol rules (ADR-0021 §2):
//   - The payload is bounded. An agent never needs to read prose docs to
//     make progress; every field it needs to act is present.
//   - `verificationCommand` is the TASK'S OWN command from the plan
//     (ADR-0018 P1) — empty when the next action is not task-scoped.
//   - `advisoryLessons` are ADVISORY ONLY. A lesson never authorizes an
//     action and never satisfies a phase invariant; the evidence gate in
//     core.workflows.feature-workflow is the sole authority (mirrors the
//     model-router invariant: the router cannot be the authority for
//     security).
//   - `blockingQuestions` is honest: an empty array means "the kit is
//     not waiting on a human", not "no question could ever matter".
//     Tier C has no approval surface today; absence of an approval UI is
//     a capability downgrade, never a policy bypass (SECURITY.md §3.1).
//
// This schema is a wire contract: any host may parse it. Breaking
// changes require a new schemaVersion (CONTRACTS.md §9).

import { z } from 'zod';
import { WorkflowStatusSchema } from './workflow.js';

export const NEXT_ACTION_SCHEMA_VERSION = 1 as const;

/** What the driver must do next to make progress on this run. */
export const NextRequiredActionSchema = z.enum([
  /** No run state exists for this feature — start one. */
  'feature.start',
  /** Agent must propose clarification questions (or attestation) before the gate opens. */
  'agent.clarification-proposal',
  /** Write the failing test for `taskId`, then run its red phase. */
  'task.red',
  /** Implement `taskId` minimally, then run its green phase. */
  'task.green',
  /** Refactor `taskId` (behavior preserved), then run its refactor phase. */
  'task.refactor',
  /**
   * A refactor story (ADR-0041): run `taskId`'s baseline — the kit runs the full verification profile
   * before any structural change. No code is written for this action.
   */
  'task.baseline',
  /** All tasks completed — audit the evidence chain and run final verification. */
  'feature.verify',
  /** The run passed final verification; nothing further is required. */
  'run.completed',
  /** No review run state exists yet — start one. */
  'review.start',
  /** Run deterministic scanners and collect code-intelligence review context. */
  'review.collect',
  /** Record two-axis assessments and adjudicated findings. */
  'review.analyze',
  /** Fix or waive open blocking findings. */
  'review.resolve',
  /** Verify freshness and close the review run. */
  'review.verify',
  /**
   * The feature is held until a human answers its blocking clarification
   * questions (`kit elicit <id>`). No feature action is offered while held,
   * and `blockingQuestions` lists the open ones. A host that does not know
   * a requiredAction must stop here rather than proceed.
   */
  'human.clarification',
]);
export type NextRequiredAction = z.infer<typeof NextRequiredActionSchema>;

/**
 * A reference to an advisory lesson surfaced by the learning loop.
 * `advisory: true` is a literal, not a flag: the type system carries the
 * promise that a lesson is advice, never authority.
 */
export const LessonRefSchema = z.object({
  lessonId: z.string().min(1),
  summary: z.string().min(1),
  advisory: z.literal(true),
});
export type LessonRef = z.infer<typeof LessonRefSchema>;

/**
 * Execution constraints the kit will enforce on the next phase
 * verification. Bounded by default; a host may not raise them beyond
 * what the phase runner enforces (core.workflows feature-workflow,
 * ProcessVerificationRunner).
 */
export const NextActionConstraintsSchema = z.object({
  /** Phase verification timeout (default 60_000 ms, runTddPhase). */
  timeoutMs: z.number().int().positive(),
  /** Output capture bound (default 10 MiB, ProcessVerificationRunner). */
  maxOutputBytes: z.number().int().positive(),
});
export type NextActionConstraints = z.infer<typeof NextActionConstraintsSchema>;

/**
 * Budget ceilings surfaced with every protocol answer (PORT-4, ADR-0036).
 * Every field is DERIVED from state the kit already persists — journal
 * event timestamps and phase attempts — never from a measurement the
 * kit cannot honestly make. There is no token proxy in this kit, so
 * there is no token field.
 */
export const NextActionBudgetSchema = z.object({
  /**
   * Wall-clock elapsed for this run so far, from the journal's
   * `workflow.started` timestamp to now, in whole minutes.
   */
  elapsedMinutes: z.number().int().nonnegative(),
  /** The run's wall-clock ceiling in whole minutes (profile `budgets.runMinutes`, default 120). */
  runMinutes: z.number().int().positive(),
  /** elapsedMinutes / runMinutes, rounded to 3 decimal places. */
  usedRatio: z.number().min(0).max(1),
  /**
   * Economy mode derived from usedRatio: 'normal' below 70%,
   * 'economy' at 70%..89% ("smallest useful change"), 'final' at 90%+
   * ("one smallest change or stop"). The thresholds are fixed policy,
   * not profile knobs — a budget the agent can negotiate upward is not
   * a ceiling.
   */
  economy: z.enum(['normal', 'economy', 'final']),
  /**
   * Phase attempts already recorded for the current task+phase
   * (passed and failed attempts both count: each ran a command).
   */
  phaseAttempts: z.number().int().nonnegative(),
  /** The per-phase attempt ceiling the recovery policy enforces (3). */
  phaseMaxAttempts: z.number().int().positive(),
});
export type NextActionBudget = z.infer<typeof NextActionBudgetSchema>;

/** The economy-mode instruction the kit appends at 70%+ (PORT-4). Fixed text, like recovery guidance. */
export const ECONOMY_MODE_INSTRUCTIONS = {
  economy:
    'ECONOMY MODE: the run has consumed at least 70% of its wall-clock budget. Make the smallest useful change that satisfies the current phase, and skip optional work.',
  final:
    'FINAL BUDGET: the run has consumed at least 90% of its wall-clock budget. Make ONE smallest change that satisfies the current phase, or stop and report where the work stands. Do not start new scope.',
} as const;

/**
 * Feedback for an attempt the evidence gate rejected. Its text is fixed
 * guidance chosen by the kit, never stored or captured output, so it is
 * safe to place in an agent's instructions.
 */
export const RecoveryHintSchema = z.object({
  classification: z.enum([
    'assertion',
    'compilation',
    'dependency',
    'discovery',
    'environment',
    'timeout',
    'unclassified',
  ]),
  action: z.literal('feedback'),
  reason: z.string().min(1),
  /** The failed attempt this hint reports, counted within the current phase (1-based). */
  attempt: z.number().int().positive(),
  maxAttempts: z.number().int().positive(),
  /**
   * PORT-5 (ADR-0037): stable identity of the gap this attempt failed
   * against — sha256 over the phase, the failure classification, and the
   * kit's own fixed reason text. Two attempts that failed the same way
   * in the same phase share a gap id; a new failure mode is a new gap
   * (and moving between gaps is progress, not repetition). Present
   * whenever the attempt carries task-targeted verification metadata
   * (schema v2 records); pre-v2 records have no classification, so
   * they carry no gap identity.
   */
  gapId: z.string().min(1).optional(),
  /**
   * Distinct gap ids this phase has already seen, oldest first,
   * including the current one (PORT-5). "Never repeat what was already
   * tried" is grounded in this list: each id marks a failure mode the
   * agent's approach already produced.
   */
  gapHistory: z.array(z.string().min(1)).max(6).optional(),
  /**
   * The gap-level verdict for the current phase (PORT-5):
   * - 'first'      — the first attempt against this gap;
   * - 'progress'   — the gap differs from the previous attempt's gap
   *                  (the agent reached a new failure mode);
   * - 'stuck'      — the same gap recurred;
   * - 'oscillating' — the last three attempts alternated between two
   *                  gaps (A → B → A): the approach is circling.
   */
  gapVerdict: z.enum(['first', 'progress', 'stuck', 'oscillating']).optional(),
  /** Consecutive attempts against the CURRENT gap, this one included (PORT-5). */
  gapAttempts: z.number().int().positive().optional(),
});
export type RecoveryHint = z.infer<typeof RecoveryHintSchema>;

export const NextActionSchema = z.object({
  schemaVersion: z.literal(NEXT_ACTION_SCHEMA_VERSION),
  /** The feature run this action belongs to (one run per feature id). */
  featureId: z.string().min(1),
  status: WorkflowStatusSchema,
  /** Target task of the next action; absent for run-level actions. */
  taskId: z.string().optional(),
  /** TDD phase the target task is in; present iff taskId is present. */
  phase: z.enum(['red', 'green', 'refactor', 'baseline']).optional(),
  requiredAction: NextRequiredActionSchema,
  /**
   * The task's own verification command from the plan (ADR-0018 P1).
   * Empty when the next action is not task-scoped (feature.start,
   * feature.verify, run.completed) — the profile commands govern there.
   */
  verificationCommand: z.array(z.string()),
  /** The literal CLI invocation that executes the required action. */
  nextInvocation: z.string().min(1),
  /** Structured MCP tool recommendation for MCP-first hosts (Workstream E). */
  nextTool: z
    .object({
      name: z.string().min(1),
      input: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  /** Questions the kit is waiting on a human to answer. Honest, possibly empty. */
  blockingQuestions: z.array(z.string()),
  /** Advisory lessons (ADVISORY ONLY — never authority; ADR-0021 §4). */
  advisoryLessons: z.array(LessonRefSchema),
  /** Present only when the last attempt was rejected and feedback is still offered. */
  recoveryHint: RecoveryHintSchema.optional(),
  constraints: NextActionConstraintsSchema,
  /**
   * Budget ceilings for this run (PORT-4, ADR-0036). Present on every
   * action for a run with a journal; absent for feature.start, where
   * the run has not begun and there is nothing to budget.
   */
  budget: NextActionBudgetSchema.optional(),
});
export type NextAction = z.infer<typeof NextActionSchema>;
