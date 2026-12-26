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
 * relationship and revision binding. Returns compatible only when revisions
 * match and no violations are found.
 */
export function validateCompatibility(input: ValidateCompatibilityInput): Result<CompatibilityValidation> {
  const violations: string[] = [];
  const limitations = [...(input.limitations ?? [])];

  // revision binding check
  if (input.relationship.revision.commitSha !== input.sourceRevisionSha) {
    violations.push(`source revision mismatch: relationship bound to ${input.relationship.revision.commitSha}, source is ${input.sourceRevisionSha}`);
  }
  if (input.relationship.evidence.commitSha !== input.relationship.revision.commitSha) {
    violations.push('evidence commit does not match revision commit');
  }

  const result: CompatibilityResult =
    violations.length === 0 ? 'compatible' : 'incompatible';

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
