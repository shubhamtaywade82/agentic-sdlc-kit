// packages/core/src/work/work-intent.ts
//
// Universal work orchestration — intent inference.
//
// Converts a WorkRoute (ADR-0052) into a WorkIntent (universal work model).
// The WorkRoute is the Kit's existing advice; WorkIntent adds autonomy
// ceiling, risk ceiling, and desired maturity from the request constraints.

import type {
  WorkIntent,
  WorkRequest,
  IntentScore,
  AutonomyCeiling,
} from '@agentic-sdlc-kit/contracts';
import type { WorkRoute } from '@agentic-sdlc-kit/contracts';

/**
 * Infer a WorkIntent from a WorkRequest and its computed WorkRoute.
 *
 * The route already contains the classified work kinds (kinds array),
 * maturity, and posture. This function extracts the intent shape,
 * adds autonomy ceiling from request constraints, and computes risk
 * ceiling from the route's posture.
 */
export function inferWorkIntent(
  request: WorkRequest,
  route: WorkRoute,
): WorkIntent {
  const primary = route.kinds[0];
  if (!primary) {
    throw new Error('WorkRoute must have at least one kind');
  }
  const secondary = route.kinds.slice(1);

  const primaryScore: IntentScore = {
    kind: primary.kind,
    confidence: primary.confidence,
    signals: primary.signals,
  };

  const secondaryScores: IntentScore[] = secondary.map((s) => ({
    kind: s.kind,
    confidence: s.confidence,
    signals: s.signals,
  }));

  const autonomyCeiling = (request.constraints.autonomyCeiling ?? 'A2') as AutonomyCeiling;
  const riskCeiling = route.posture.ceiling;
  const desiredMaturity =
    request.constraints.maturity ?? route.maturity;

  const confidence = route.kinds.reduce(
    (sum, k) => sum + k.confidence,
    0,
  ) / route.kinds.length;

  const explanation = buildExplanation(route, primaryScore, secondaryScores);

  return {
    schemaVersion: 1,
    primary: primaryScore,
    secondary: secondaryScores,
    confidence,
    explanation,
    desiredMaturity,
    autonomyCeiling,
    riskCeiling,
  };
}

function buildExplanation(
  route: WorkRoute,
  primary: IntentScore,
  secondary: IntentScore[],
): string {
  const parts: string[] = [];
  parts.push(`Primary work kind: ${primary.kind} (${(primary.confidence * 100).toFixed(0)}% confidence).`);
  if (secondary.length > 0) {
    parts.push(
      `Secondary kinds: ${secondary.map((s) => `${s.kind} (${(s.confidence * 100).toFixed(0)}%)`).join(', ')}.`,
    );
  }
  parts.push(`Stacks: ${route.stacks.join(', ') || 'none detected'}.`);
  parts.push(`Maturity: ${route.maturity}.`);
  parts.push(`Verification: ${route.verification}.`);
  if (route.limitations.length > 0) {
    parts.push(`Limitations: ${route.limitations.join('; ')}.`);
  }
  return parts.join(' ');
}
