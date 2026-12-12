// packages/contracts/src/learning/tuning.ts
//
// Guarded self-tuning (PORT-7, from the cursor-kit synthesis;
// ADR-0039). The kit measures its own TDD loops from the journal (the
// only source of truth it already keeps), finds drift against
// deterministic thresholds, and proposes changes — but a human applies
// or rejects every change, and every applied change is evaluated on
// later runs against quality guardrails before it can be kept.
//
// The trust model matches PORT-6 exactly:
//   - agents may run analyze/propose/status/list/show/evaluate — every
//     one is read-only or additive, and a PROPOSAL never changes
//     behavior (nothing reads thresholds from a proposal);
//   - only humans apply/reject/keep/revert (ADR-0021 declared actor;
//     the CLI refuses agent hosts, exit 3), and every decision is
//     journaled on the kit chain so the tuning history is tamper-evident;
//   - one applied change at a time (max_concurrent=1) so an effect can
//     be attributed; evaluate compares baseline vs. after on the
//     proposal's metric, and the QUALITY GUARDRAILS (first-pass success
//     and review loops) can veto an "improvement" that costs quality.
//
// Honest limits (ADR-0039): thresholds are starting guesses, not
// laws; a small sample is noisy (findings require completedRuns >=
// minRunsForFindings); and the metrics measure the KIT's loops, not
// the product.

import { z } from 'zod';

export const TUNING_SCHEMA_VERSION = 1 as const;

/** The metrics the analyzer derives from the journal. Lower is better unless the name says otherwise. */
export const TuningMetricSchema = z.enum([
  /** Phase attempts per task (passed and failed attempts both count: each ran a command). */
  'attempts_per_task',
  /** Share of tasks whose FIRST attempt at each phase passed (higher is better). */
  'first_pass_rate',
  /** Green attempts that failed per task (implementation churn). */
  'green_failures_per_task',
  /** Rejected Red attempts per task (non-assertion failures: env, compile, discovery). */
  'red_rejections_per_task',
  /** Review loops per completed run (review.resolved -> rework cycles). */
  'review_loops_per_run',
  /** Tasks that hit the attempt ceiling and blocked, per task. */
  'blocked_rate',
  /** Test-strength failures per task (mutation survivors). */
  'strength_failures_per_task',
]);
export type TuningMetric = z.infer<typeof TuningMetricSchema>;

export const METRIC_DIRECTION: Record<TuningMetric, 'lower' | 'higher'> = {
  attempts_per_task: 'lower',
  first_pass_rate: 'higher',
  green_failures_per_task: 'lower',
  red_rejections_per_task: 'lower',
  review_loops_per_run: 'lower',
  blocked_rate: 'lower',
  strength_failures_per_task: 'lower',
};

/** Deterministic thresholds. Starting guesses (ADR-0039); a project tunes them via profile. */
export const TuningThresholdsSchema = z.object({
  attempts_per_task: z.number().positive(),
  first_pass_rate: z.number().min(0).max(1),
  green_failures_per_task: z.number().positive(),
  red_rejections_per_task: z.number().positive(),
  review_loops_per_run: z.number().positive(),
  blocked_rate: z.number().min(0).max(1),
  strength_failures_per_task: z.number().positive(),
  /** Minimum completed runs before findings are produced (noise floor). */
  min_runs_for_findings: z.number().int().positive().default(3),
  /** Minimum completed runs after apply before evaluate gives a verdict. */
  min_runs_for_evaluation: z.number().int().positive().default(3),
  /** Relative change (fraction) that counts as improved/worse. */
  improve_threshold: z.number().min(0).default(0.1),
});
export type TuningThresholds = z.infer<typeof TuningThresholdsSchema>;

export const DEFAULT_TUNING_THRESHOLDS: TuningThresholds = TuningThresholdsSchema.parse({
  attempts_per_task: 2.5,
  first_pass_rate: 0.6,
  green_failures_per_task: 1,
  red_rejections_per_task: 0.5,
  review_loops_per_run: 1,
  blocked_rate: 0.1,
  strength_failures_per_task: 0.5,
  min_runs_for_findings: 3,
  min_runs_for_evaluation: 3,
  improve_threshold: 0.1,
});

/** Quality guardrails: an improvement that breaches them is regressed quality, and evaluate says revert. */
export const TuningGuardrailsSchema = z.object({
  /** Largest acceptable drop of first_pass_rate (percentage points). */
  max_first_pass_drop_pts: z.number().min(0).default(15),
  /** Largest acceptable relative increase of review_loops_per_run (percent). */
  max_review_loops_increase_pct: z.number().min(0).default(25),
});
export type TuningGuardrails = z.infer<typeof TuningGuardrailsSchema>;

export const DEFAULT_TUNING_GUARDRAILS: TuningGuardrails = TuningGuardrailsSchema.parse({});

/** One finding: a deterministic rule over journal-derived metrics. */
export const TuningFindingSchema = z.object({
  /** The rule that fired (e.g. R-ATTEMPTS). */
  rule: z.string().min(1),
  severity: z.enum(['high', 'medium', 'low']),
  title: z.string().min(1),
  metric: TuningMetricSchema,
  value: z.number(),
  threshold: z.number(),
  /** How far past the threshold (>= 1); ties break by excess. */
  excess: z.number().positive(),
  /** Bounded, pre-redacted evidence lines (journal event counts, never raw output). */
  evidence: z.array(z.string()).min(1),
  /** Where the fix belongs: a kit surface, not a product file. */
  target: z.string().min(1),
  /** The concrete change the human should consider. */
  action: z.string().min(1),
});
export type TuningFinding = z.infer<typeof TuningFindingSchema>;

/** The analysis: aggregates + findings, derived wholly from the journal. */
export const TuningAnalysisSchema = z.object({
  schemaVersion: z.literal(TUNING_SCHEMA_VERSION),
  generatedAt: z.string().min(1),
  /** Completed runs the analysis covered. */
  completedRuns: z.number().int().nonnegative(),
  tasks: z.number().int().nonnegative(),
  /** Findings require completedRuns >= thresholds.minRunsForFindings. */
  findings: z.array(TuningFindingSchema),
  metrics: z.record(z.string(), z.number()),
});
export type TuningAnalysis = z.infer<typeof TuningAnalysisSchema>;

/** A tuning proposal and its lifecycle. */
export const TuningProposalStatusSchema = z.enum(['proposed', 'applied', 'rejected', 'kept', 'reverted']);
export type TuningProposalStatus = z.infer<typeof TuningProposalStatusSchema>;

export const TuningProposalSchema = z.object({
  schemaVersion: z.literal(TUNING_SCHEMA_VERSION),
  id: z.string().regex(/^T-\d{8}-\d{3}$/),
  /** The rule that produced it (dedup: one open proposal per rule). */
  rule: z.string().min(1),
  title: z.string().min(1),
  metric: TuningMetricSchema,
  severity: z.enum(['high', 'medium', 'low']),
  /** The kit surface to change and the concrete action. */
  target: z.string().min(1),
  action: z.string().min(1),
  evidence: z.array(z.string()).default([]),
  status: TuningProposalStatusSchema,
  createdAt: z.string().min(1),
  /** Baseline metrics snapshot at apply time (evaluate compares against it). */
  baseline: z.record(z.string(), z.number()).optional(),
  appliedAt: z.string().min(1).optional(),
  appliedBy: z.string().min(1).optional(),
  /** The PR/commit/ref where the human made the change (apply requires it). */
  appliedRef: z.string().min(1).optional(),
  rejectedBy: z.string().min(1).optional(),
  rejectReason: z.string().min(1).optional(),
  /** The latest evaluation result, when one ran. */
  evaluation: z
    .object({
      at: z.string().min(1),
      runsAfter: z.number().int().nonnegative(),
      needed: z.number().int().positive(),
      verdict: z.enum([
        'improved',
        'neutral',
        'worse',
        'regressed quality',
        'no baseline',
        'insufficient data',
      ]),
      recommendation: z.enum(['keep', 'revert', 'judge manually', 'wait for more runs']),
      changePct: z.number().optional(),
      guardrailBreaches: z.array(z.string()).default([]),
    })
    .optional(),
});
export type TuningProposal = z.infer<typeof TuningProposalSchema>;
