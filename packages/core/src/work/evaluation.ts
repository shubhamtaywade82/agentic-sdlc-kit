// packages/core/src/work/evaluation.ts
//
// Universal work orchestration — evaluation framework (ADR-0053 §12).
//
// Runs evaluation scenarios against the universal work orchestration
// system and computes aggregate metrics.

import type {
  EvaluationScenario,
  EvaluationResult,
  EvaluationMetrics,
} from '@agentic-sdlc-kit/contracts';
import { routeWork } from './route.js';

export interface EvaluationInput {
  readonly scenarios: EvaluationScenario[];
  readonly projectRoot: string;
  readonly home?: string;
  readonly env?: NodeJS.ProcessEnv;
}

/**
 * Run a single evaluation scenario.
 */
export async function evaluateScenario(
  scenario: EvaluationScenario,
  projectRoot: string,
): Promise<EvaluationResult> {
  const start = Date.now();

  const route = await routeWork(
    { text: scenario.request },
    { projectRoot, home: process.env.HOME, env: process.env },
  );

  const actualPrimaryKind = route.kinds[0]?.kind ?? 'unknown';
  const kindMatch = actualPrimaryKind === scenario.expectedPrimaryKind;
  const verificationMatch = scenario.expectedVerification
    ? route.verification === scenario.expectedVerification
    : undefined;
  const maturityMatch = scenario.expectedMaturity
    ? route.maturity === scenario.expectedMaturity
    : undefined;

  const durationMs = Date.now() - start;

  return {
    scenarioId: scenario.id,
    kindMatch,
    verificationMatch,
    maturityMatch,
    actualPrimaryKind,
    actualVerification: route.verification,
    actualMaturity: route.maturity,
    capabilitiesSelected: route.capabilities.length,
    artifactsDiscovered: 0,
    limitationsReported: route.limitations.length,
    durationMs,
  };
}

/**
 * Run all evaluation scenarios and compute aggregate metrics.
 */
export async function runEvaluation(input: EvaluationInput): Promise<EvaluationMetrics> {
  const results: EvaluationResult[] = [];

  for (const scenario of input.scenarios) {
    const result = await evaluateScenario(scenario, input.projectRoot);
    results.push(result);
  }

  const kindMatches = results.filter((r) => r.kindMatch).length;
  const verificationMatches = results.filter((r) => r.verificationMatch === true).length;
  const totalCapabilities = results.reduce((s, r) => s + r.capabilitiesSelected, 0);
  const totalArtifacts = results.reduce((s, r) => s + r.artifactsDiscovered, 0);
  const totalLimitations = results.reduce((s, r) => s + r.limitationsReported, 0);
  const totalDuration = results.reduce((s, r) => s + r.durationMs, 0);

  return {
    schemaVersion: 1,
    totalScenarios: results.length,
    kindMatches,
    kindMatchRate: results.length > 0 ? kindMatches / results.length : 0,
    verificationMatches,
    verificationMatchRate: results.length > 0 ? verificationMatches / results.length : 0,
    avgCapabilitiesSelected: results.length > 0 ? totalCapabilities / results.length : 0,
    avgArtifactsDiscovered: results.length > 0 ? totalArtifacts / results.length : 0,
    avgLimitationsReported: results.length > 0 ? totalLimitations / results.length : 0,
    avgDurationMs: results.length > 0 ? totalDuration / results.length : 0,
    evaluatedAt: new Date().toISOString(),
  };
}
