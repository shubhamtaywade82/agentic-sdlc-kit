// packages/contracts/src/elicitation/elicitation.ts
//
// Elicitation (Discovery & Clarification) contract — v2 (ADR-0064).
// Agent-derived, evidence-gated clarification: questions are proposed by the
// agent with rationale + validated evidence refs, not drawn from a static bank.

import { z } from 'zod';

export const ClarificationQuestionSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  prompt: z.string().min(1),
  options: z.array(z.string()).default([]),
  /** More than one option can apply. The stored answer joins the picked options with commas. */
  multiSelect: z.boolean().optional(),
  blocking: z.boolean(),
  rationale: z.string().min(1),
  evidence: z.array(z.string().min(1)).min(1),
  riskTags: z.array(z.enum(['schema', 'auth', 'production', 'data-sensitivity'])).optional(),
  proposedAnswer: z.string().optional(),
});

export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;

export const AnswerSourceSchema = z.enum(['user', 'assumption']);

export const AnswerSchema = z.object({
  questionId: z.string().min(1),
  value: z.string().min(1),
  source: AnswerSourceSchema,
  answeredAt: z.string().min(1),
  confirmedProposal: z.boolean().optional(),
  /** The user took the assistant's recommendation: for this question, or unasked after "don't ask again". */
  fromRecommendation: z.enum(['picked', 'unasked']).optional(),
});

export type Answer = z.infer<typeof AnswerSchema>;

export const ElicitationRecordV1Schema = z.object({
  schemaVersion: z.literal(1),
  featureId: z.string().min(1),
  answers: z.array(AnswerSchema),
});

export type ElicitationRecordV1 = z.infer<typeof ElicitationRecordV1Schema>;

export const ElicitationProposalSchema = z.object({
  proposedBy: z.object({
    kind: z.enum(['agent', 'human']),
    host: z.string().optional(),
  }),
  proposedAt: z.string().min(1),
  questions: z.array(ClarificationQuestionSchema),
  basis: z.array(z.string().min(1)).default([]),
});

export type ElicitationProposal = z.infer<typeof ElicitationProposalSchema>;

export const ElicitationRecordV2Schema = z.object({
  schemaVersion: z.literal(2),
  featureId: z.string().min(1),
  proposal: ElicitationProposalSchema,
  answers: z.array(AnswerSchema),
});

export type ElicitationRecordV2 = z.infer<typeof ElicitationRecordV2Schema>;

export const ElicitationRecordSchema = z.union([ElicitationRecordV1Schema, ElicitationRecordV2Schema]);

export type ElicitationRecord = ElicitationRecordV1 | ElicitationRecordV2;
