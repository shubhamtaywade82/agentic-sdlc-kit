// packages/contracts/src/agent-tools/review.ts
//
// Strict input schemas for first-class review MCP tools.

import { z } from 'zod';
import { ReviewFindingSchema } from '../review/findings.js';

export const REVIEW_TOOL_NAMES = [
  'kit_review_status',
  'kit_review_collect',
  'kit_review_findings',
  'kit_review_resolve',
] as const;
export type ReviewToolName = (typeof REVIEW_TOOL_NAMES)[number];

const ReviewIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'invalid review id');

export const KitReviewStatusInputSchema = z.object({ reviewId: ReviewIdSchema }).strict();
export type KitReviewStatusInput = z.infer<typeof KitReviewStatusInputSchema>;

export const KitReviewCollectInputSchema = z
  .object({
    reviewId: ReviewIdSchema,
    baseRef: z.string().min(1).optional(),
    files: z.array(z.string().min(1)).optional(),
    specPath: z.string().min(1).optional(),
  })
  .strict();
export type KitReviewCollectInput = z.infer<typeof KitReviewCollectInputSchema>;

export const KitReviewFindingsInputSchema = z
  .object({
    reviewId: ReviewIdSchema,
    standardsAssessment: z.string().min(1),
    specificationAssessment: z.string().min(1),
    findings: z.array(ReviewFindingSchema),
  })
  .strict();
export type KitReviewFindingsInput = z.infer<typeof KitReviewFindingsInputSchema>;

export const KitReviewResolveInputSchema = z
  .object({
    reviewId: ReviewIdSchema,
    findingId: z.string().regex(/^F-\d{3,}$/, 'finding id must match F-NNN'),
    disposition: z.enum(['fixed', 'waived']),
    waiverReason: z.string().min(5).optional(),
  })
  .strict();
export type KitReviewResolveInput = z.infer<typeof KitReviewResolveInputSchema>;
