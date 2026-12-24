// packages/core/src/work/routing-comparison.ts
//
// Universal work orchestration — routing comparison (D6-ROUTING-01).

import type { RoutingComparison, RoutingMetrics } from '@agentic-sdlc-kit/contracts';
import { routingComparisonSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface EvaluateRoutingComparisonInput {
  readonly baseline: string;
  readonly candidate: string;
  readonly baselineMetrics: RoutingMetrics;
  readonly candidateMetrics: RoutingMetrics;
  readonly limitations?: readonly string[];
}

/**
 * Evaluate a routing comparison. The candidate passes only when it meets or
 * beats the baseline on recall and selection quality, has zero prohibited
 * selections, and does not exceed the baseline on context size or latency
 * (latency allowed up to 2x). Shadow execution does no writes.
 */
export function evaluateRoutingComparison(input: EvaluateRoutingComparisonInput): Result<RoutingComparison> {
  const reasons: string[] = [];
  const b = input.baselineMetrics;
  const c = input.candidateMetrics;

  if (c.recall < b.recall) reasons.push(`candidate recall ${c.recall} < baseline ${b.recall}`);
  if (c.selectionQuality < b.selectionQuality) reasons.push(`candidate selection quality ${c.selectionQuality} < baseline ${b.selectionQuality}`);
  if (c.prohibitedSelections !== 0) reasons.push(`candidate has ${c.prohibitedSelections} prohibited selections`);
  if (c.contextSize > b.contextSize) reasons.push(`candidate context size ${c.contextSize} > baseline ${b.contextSize}`);
  if (c.latencyMs > b.latencyMs * 2) reasons.push(`candidate latency ${c.latencyMs}ms > 2x baseline ${b.latencyMs}ms`);

  const candidatePasses = reasons.length === 0;

  const candidate: RoutingComparison = {
    schemaVersion: 1,
    baseline: input.baseline,
    candidate: input.candidate,
    baselineMetrics: b,
    candidateMetrics: c,
    candidatePasses,
    reasons,
    limitations: [...(input.limitations ?? [])],
  };

  const parsed = routingComparisonSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`routing comparison invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
