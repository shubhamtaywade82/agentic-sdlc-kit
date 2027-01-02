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
 * Validate compatibility between two components from their contract relationship
 * and revision binding. A revision or evidence mismatch is incompatible. Contract
 * content is not compared yet, so matching revisions are inconclusive.
 */
export function validateCompatibility(input: ValidateCompatibilityInput): Result<CompatibilityValidation> {
  const violations: string[] = [];
  const limitations = [...(input.limitations ?? [])];

  // revision binding check
  const boundSha = input.relationship.revision.commitSha;
  if (boundSha !== input.sourceRevisionSha) {
    violations.push(`source revision mismatch: relationship bound to ${boundSha}, source is ${input.sourceRevisionSha}`);
  }
  if (boundSha !== input.targetRevisionSha) {
    violations.push(`target revision mismatch: relationship bound to ${boundSha}, target is ${input.targetRevisionSha}`);
  }
  if (input.relationship.evidence.commitSha !== boundSha) {
    violations.push('evidence commit does not match revision commit');
  }

  const result: CompatibilityResult =
    violations.length === 0 ? 'inconclusive' : 'incompatible';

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
