// packages/contracts/src/improvement/review.ts
//
// A focused AI review request (ADR-0028 §4, P2.4). The kit has no review engine of its own: it asks
// ci-agent's gated `ai-review.yml` workflow for one review with one responsibility. The kinds must
// match tools/ci-agent/src/review/request.ts and the workflow's `kind` choices; a test keeps all
// three in step.

import { z } from 'zod';

export const REVIEW_KINDS = [
  'correctness',
  'security',
  'testing',
  'architecture',
  'performance',
  'maintainability',
  'documentation',
  'custom',
] as const;
export const ReviewKindSchema = z.enum(REVIEW_KINDS);
export type ReviewKind = z.infer<typeof ReviewKindSchema>;

export const REVIEW_INSTRUCTION_MAX = 500;

export const ReviewRequestSchema = z
  .object({
    pr: z.number().int().positive(),
    kind: ReviewKindSchema,
    instruction: z.string().trim().min(1).max(REVIEW_INSTRUCTION_MAX).optional(),
  })
  .strict()
  .refine((r) => r.kind !== 'custom' || r.instruction !== undefined, {
    message: 'a custom review needs an instruction',
    path: ['instruction'],
  })
  .refine((r) => r.kind === 'custom' || r.instruction === undefined, {
    message: 'only a custom review takes an instruction',
    path: ['instruction'],
  });
export type ReviewRequest = z.infer<typeof ReviewRequestSchema>;
