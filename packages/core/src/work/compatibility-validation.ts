// packages/core/src/work/compatibility-validation.ts
//
// Universal work orchestration — compatibility validation (D7, first candidate).

import type {
  CompatibilityResult,
  CompatibilityValidation,
  CompatibilityValidationSet,
  ContractRelationship,
} from '@agentic-sdlc-kit/contracts';
import { compatibilityValidationSetSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface ValidateCompatibilityInput {
  readonly sourceComponent: string;
  readonly targetComponent: string;
  readonly relationship: ContractRelationship;
  readonly sourceRevisionSha: string;
  readonly targetRevisionSha: string;
  readonly limitations?: readonly string[];
}

/**
 * Validate compatibility between two components based on their contract
 * relationship and revision binding. Verdicts:
 *
 * - 'incompatible' — a revision binding contradiction: source or target
 *   revision does not match the relationship's bound revision.
 * - 'inconclusive' — the evidence commit does not match the bound revision,
 *   so the evidence available was not read at the revision under validation
 *   and no contract evidence could be compared. Never counts as passed.
 * - 'compatible' — every binding matches AND the evidence commit matches the
 *   bound revision, i.e. the only case where contract evidence recorded at
 *   the validated revision was actually compared.
 *
 * This function compares revision binding metadata only; it never reads or
 * compares contract content.
 */
export function validateCompatibility(input: ValidateCompatibilityInput): Result<CompatibilityValidation> {
  const violations: string[] = [];
  const limitations = [...(input.limitations ?? [])];

  // revision binding checks — source and target must both match the bound
  // revision (the target revision was previously accepted but never compared)
  if (input.relationship.revision.commitSha !== input.sourceRevisionSha) {
    violations.push(`source revision mismatch: relationship bound to ${input.relationship.revision.commitSha}, source is ${input.sourceRevisionSha}`);
  }
  if (input.relationship.revision.commitSha !== input.targetRevisionSha) {
    violations.push(`target revision mismatch: relationship bound to ${input.relationship.revision.commitSha}, target is ${input.targetRevisionSha}`);
  }

  // Evidence captured at a different commit cannot validate the bound
  // revision: no contract evidence was compared, so the honest verdict is
  // 'inconclusive' (never presented as passing), not a definitive negative.
  const evidenceCompared =
    input.relationship.evidence.commitSha === input.relationship.revision.commitSha;
  if (!evidenceCompared) {
    limitations.push(`no contract evidence compared: evidence commit ${input.relationship.evidence.commitSha} was not read at the bound revision ${input.relationship.revision.commitSha}`);
  }

  const result: CompatibilityResult =
    violations.length > 0
      ? 'incompatible'
      : evidenceCompared
        ? 'compatible'
        : 'inconclusive';

  const candidate: CompatibilityValidation = {
    sourceComponent: input.sourceComponent,
    targetComponent: input.targetComponent,
    relationship: input.relationship,
    result,
    violations,
    limitations,
  };

  return { ok: true, value: candidate };
}

export interface BuildCompatibilitySetInput {
  readonly validations: readonly CompatibilityValidation[];
  readonly limitations?: readonly string[];
}

export function buildCompatibilitySet(input: BuildCompatibilitySetInput): Result<CompatibilityValidationSet> {
  const candidate = {
    schemaVersion: 1 as const,
    validations: [...input.validations],
    limitations: [...(input.limitations ?? [])],
  };
  const parsed = compatibilityValidationSetSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`compatibility set invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
