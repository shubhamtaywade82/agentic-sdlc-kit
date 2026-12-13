// packages/contracts/src/review/review-status.ts
//
// `kit review <id> verdict --json` (review-status/1). The kit is the only verdict authority: a host pane
// reads this payload and never derives a verdict from the run state itself. The verdict, the freshness and
// the gate are read from the same journal and fingerprint the feature gate reads (review-next-action.ts),
// so what a pane shows is what the completion gate will do.

import { z } from 'zod';

export const REVIEW_STATUS_SCHEMA_VERSION = 1 as const;

/**
 * `passed`: the latest review.finalized event passed. `none`: no passed review is recorded. The kit journals
 * only passed reviews (a refused verify leaves no event), so a review that did not pass reads as `none`.
 */
export const ReviewVerdictStatusSchema = z.enum(['passed', 'none']);
export type ReviewVerdictStatus = z.infer<typeof ReviewVerdictStatusSchema>;

/**
 * `fresh`: the reviewed content is the content present now. `stale`: it changed after the review. `unknown`:
 * the current content cannot be established (git failed), so the kit cannot claim freshness. `none`: there is
 * no passed review to judge.
 */
export const ReviewFreshnessSchema = z.enum(['fresh', 'stale', 'unknown', 'none']);
export type ReviewFreshness = z.infer<typeof ReviewFreshnessSchema>;

export const ReviewStatusSchema = z
  .object({
    schemaVersion: z.literal(REVIEW_STATUS_SCHEMA_VERSION),
    runId: z.string().min(1),
    verdict: ReviewVerdictStatusSchema,
    freshness: ReviewFreshnessSchema,
    /** Open only when the latest review passed and its content is still fresh: the feature gate's own rule. */
    gateOpen: z.boolean(),
    /** Why the gate is closed; null when it is open. */
    reason: z.string().nullable(),
  })
  .strict()
  .refine((s) => s.gateOpen === (s.verdict === 'passed' && s.freshness === 'fresh'), {
    message: 'gateOpen must equal (verdict passed AND freshness fresh)',
  })
  .refine((s) => (s.gateOpen ? s.reason === null : typeof s.reason === 'string' && s.reason.length > 0), {
    message: 'reason is null when the gate is open and a non-empty explanation when it is closed',
  });
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;
