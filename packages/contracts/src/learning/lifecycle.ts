// packages/contracts/src/learning/lifecycle.ts
//
// Graduation lifecycle for engineering memory (issue #47, ADR-0030). A distilled rule starts as a
// `candidate`. It reaches `graduated` only with a hold-out bench delta on record. The schema enforces
// that rule too: a graduated or suspect entry without a delta does not parse, so no writer can
// persist an unvalidated rule as validated.

import { z } from 'zod';

export const LIFECYCLE_STATES = ['candidate', 'graduated', 'suspect', 'retired'] as const;
export const LifecycleStateSchema = z.enum(LIFECYCLE_STATES);
export type LifecycleState = z.infer<typeof LifecycleStateSchema>;

/**
 * A hold-out comparison of a candidate against the same suite without it. Rates are fractions. The
 * delta is measured on the hold-out split only: tune-split runs are where a candidate was found, so
 * they cannot validate it.
 */
export const BenchDeltaSchema = z
  .object({
    suiteName: z.string().min(1),
    suiteVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    split: z.literal('holdout'),
    baselineSuccessRate: z.number().min(0).max(1),
    candidateSuccessRate: z.number().min(0).max(1),
    /** candidateSuccessRate minus baselineSuccessRate. */
    successDelta: z.number().min(-1).max(1),
    /** Lower bound of the 95% interval on successDelta (Newcombe over two Wilson intervals). Graduation needs it to clear the policy. */
    successDeltaLowerBound: z.number().min(-1).max(1),
    /** Upper bound of the same interval. */
    successDeltaUpperBound: z.number().min(-1).max(1),
    /** Percent change of the median run duration. Wall-clock is the only cost the bench records today. */
    costDeltaPct: z.number(),
    /** Scored hold-out runs behind the candidate's rate (infrastructure errors excluded). */
    holdoutRuns: z.number().int().positive(),
    /** SHA-256 over the canonical candidate report, so the evidence can be re-checked. */
    reportDigest: z.string().regex(/^[a-f0-9]{64}$/),
    evaluatedAt: z.string().datetime(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.successDeltaLowerBound > d.successDelta || d.successDelta > d.successDeltaUpperBound) {
      ctx.addIssue({
        code: 'custom',
        message: 'the success delta must lie inside its own interval',
        path: ['successDelta'],
      });
    }
  });
export type BenchDelta = z.infer<typeof BenchDeltaSchema>;

export const LearningLifecycleSchema = z
  .object({
    state: LifecycleStateSchema,
    /** Consecutive hold-out regressions since the last non-regressing delta. */
    consecutiveRegressions: z.number().int().nonnegative(),
    delta: BenchDeltaSchema.optional(),
  })
  .strict()
  .superRefine((lc, ctx) => {
    if ((lc.state === 'graduated' || lc.state === 'suspect') && lc.delta === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `a ${lc.state} rule requires a recorded bench delta`,
        path: ['delta'],
      });
    }
    if (lc.state === 'graduated' && lc.delta !== undefined && lc.delta.successDelta < 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'a graduated rule cannot carry a regressing bench delta',
        path: ['delta', 'successDelta'],
      });
    }
  });
export type LearningLifecycle = z.infer<typeof LearningLifecycleSchema>;

/** Thresholds for graduating and retiring a rule (ADR-0030). Each field is validated on construction. */
export const GraduationPolicySchema = z
  .object({
    /**
     * Smallest acceptable lower bound of the success-delta interval. Zero requires the interval to exclude
     * a regression, so a tie whose interval reaches below zero does not graduate.
     */
    minDelta: z.number().min(0).max(1),
    /** Largest acceptable percent increase of the median run duration at graduation. */
    maxCostDeltaPct: z.number().min(0),
    /** Consecutive regressions that retire a rule. At least 2, so every rule gets a suspect grace period. */
    retireAfterRegressions: z.number().int().min(2),
    /** Scored hold-out runs each side needs before a delta is accepted. */
    minHoldoutRuns: z.number().int().min(1),
  })
  .strict();
export type GraduationPolicy = z.infer<typeof GraduationPolicySchema>;
