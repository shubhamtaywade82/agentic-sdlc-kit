// packages/contracts/src/work/evaluation.ts
//
// Universal work orchestration — evaluation framework (ADR-0053 §12).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;
const identifier = z.string().min(1);

export const EvaluationScenarioSchema = z.strictObject({
  id: identifier,
  description: z.string().min(1),
  request: z.string().min(1),
  expectedPrimaryKind: z.string().min(1),
  expectedVerification: z.string().min(1).optional(),
  expectedMaturity: z.string().min(1).optional(),
  repositoryPath: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).default([]),
});
export type EvaluationScenario = z.infer<typeof EvaluationScenarioSchema>;

export const EvaluationResultSchema = z.strictObject({
  scenarioId: identifier,
  kindMatch: z.boolean(),
  verificationMatch: z.boolean().optional(),
  maturityMatch: z.boolean().optional(),
  actualPrimaryKind: z.string().min(1),
  actualVerification: z.string().min(1).optional(),
  actualMaturity: z.string().min(1).optional(),
  capabilitiesSelected: z.number().int().min(0),
  artifactsDiscovered: z.number().int().min(0),
  limitationsReported: z.number().int().min(0),
  durationMs: z.number().int().min(0),
});
export type EvaluationResult = z.infer<typeof EvaluationResultSchema>;

export const EvaluationMetricsSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  totalScenarios: z.number().int().min(0),
  kindMatches: z.number().int().min(0),
  kindMatchRate: z.number().min(0).max(1),
  verificationMatches: z.number().int().min(0).default(0),
  verificationMatchRate: z.number().min(0).max(1).default(0),
  avgCapabilitiesSelected: z.number().min(0).default(0),
  avgArtifactsDiscovered: z.number().min(0).default(0),
  avgLimitationsReported: z.number().min(0).default(0),
  avgDurationMs: z.number().min(0).default(0),
  evaluatedAt: z.string().min(1),
});
export type EvaluationMetrics = z.infer<typeof EvaluationMetricsSchema>;

export const evaluationScenarioSchema = EvaluationScenarioSchema;
export const evaluationResultSchema = EvaluationResultSchema;
export const evaluationMetricsSchema = EvaluationMetricsSchema;
