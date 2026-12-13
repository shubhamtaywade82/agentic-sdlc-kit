// packages/contracts/src/dashboard/reviews.ts
//
// First-class review runs (`state/review-runs/<runId>.json`). A review run is
// not linked to a feature in its record, so the dashboard lists runs as their
// own section rather than attributing them to a feature.

import { z } from 'zod';
import { ReviewDispositionSchema, ReviewSeveritySchema } from '../review/findings.js';
import { SectionStatusSchema } from './sections.js';


export const SeverityCountsSchema = z.object({
  P0: z.number().int().nonnegative(),
  P1: z.number().int().nonnegative(),
  P2: z.number().int().nonnegative(),
  P3: z.number().int().nonnegative(),
  Nit: z.number().int().nonnegative(),
});
export type SeverityCounts = z.infer<typeof SeverityCountsSchema>;

export const ReviewFindingSnapshotSchema = z.object({
  id: z.string().regex(/^F-\d{3,}$/),
  severity: ReviewSeveritySchema,
  axis: z.enum(['standards', 'specification']),
  disposition: ReviewDispositionSchema,
  adjudication: z.enum(['confirmed', 'hypothesis', 'rejected']),
  title: z.string().min(1),
  path: z.string().min(1),
  line: z.number().int().positive().nullable(),
});
export type ReviewFindingSnapshot = z.infer<typeof ReviewFindingSnapshotSchema>;

export const ReviewRunSnapshotSchema = z.object({
  runId: z.string().min(1),
  stage: z.enum(['collect', 'analyze', 'resolve', 'verify', 'completed']),
  revision: z.string().min(1),
  baseRef: z.string().min(1),
  headRef: z.string().min(1),
  counts: z.object({
    total: z.number().int().nonnegative(),
    confirmedOpen: z.number().int().nonnegative(),
    hypotheses: z.number().int().nonnegative(),
    waived: z.number().int().nonnegative(),
    fixed: z.number().int().nonnegative(),
  }),
  /** Confirmed findings still open, by severity. No blocking policy is applied: that belongs to project settings. */
  confirmedOpenBySeverity: SeverityCountsSchema,
  findings: z.array(ReviewFindingSnapshotSchema),
});
export type ReviewRunSnapshot = z.infer<typeof ReviewRunSnapshotSchema>;

export const ReviewsSnapshotSchema = z.object({
  status: SectionStatusSchema,
  reason: z.string().optional(),
  /** Ordered by runId for a stable render. */
  items: z.array(ReviewRunSnapshotSchema),
});
export type ReviewsSnapshot = z.infer<typeof ReviewsSnapshotSchema>;
