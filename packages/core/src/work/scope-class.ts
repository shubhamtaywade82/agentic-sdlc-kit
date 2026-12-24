// packages/core/src/work/scope-class.ts
//
// Universal work orchestration — evidence-based scope classes (D5-CAT-03).

import type { ScopeClass, ScopeEntry, ScopeAssessment } from '@agentic-sdlc-kit/contracts';
import { scopeAssessmentSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface ScopeClassificationInput {
  readonly componentId: string;
  readonly hasRelationshipEvidence: boolean;
  readonly isExcluded: boolean;
  readonly isInaccessible: boolean;
  readonly isCandidate: boolean;
}

/**
 * Classify a single component into a scope class based on evidence.
 */
export function classifyScope(input: ScopeClassificationInput): {
  scopeClass: ScopeClass;
  rationale: string;
  limitations: string[];
} {
  const limitations: string[] = [];
  if (input.isInaccessible) {
    limitations.push(`Component ${input.componentId} is inaccessible; treated as unknown, not irrelevant`);
    return { scopeClass: 'unknown', rationale: 'Inaccessible component; cannot verify scope', limitations };
  }
  if (input.isExcluded) {
    return { scopeClass: 'excluded', rationale: 'Excluded by evidence (unrelated or non-serving component)', limitations };
  }
  if (input.hasRelationshipEvidence) {
    return { scopeClass: 'supported', rationale: 'Relationship evidence present', limitations };
  }
  if (input.isCandidate) {
    return { scopeClass: 'candidate', rationale: 'Discovered but not verified', limitations };
  }
  return { scopeClass: 'unknown', rationale: 'No evidence available', limitations };
}

export interface ScopeEntryInput {
  readonly componentId: string;
  readonly scopeClass: ScopeClass;
  readonly rationale: string;
  readonly limitations?: readonly string[];
}

export function buildScopeAssessment(entries: readonly ScopeEntryInput[], aggregateLimitations?: readonly string[]): Result<ScopeAssessment> {
  const mapped: ScopeEntry[] = entries.map((e) => ({
    componentId: e.componentId,
    scopeClass: e.scopeClass,
    rationale: e.rationale,
    limitations: [...(e.limitations ?? [])],
  }));
  const candidate: ScopeAssessment = {
    schemaVersion: 1,
    entries: mapped,
    limitations: [...(aggregateLimitations ?? [])],
  };
  const parsed = scopeAssessmentSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`scope assessment invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
