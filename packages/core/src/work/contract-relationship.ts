// packages/core/src/work/contract-relationship.ts
//
// Universal work orchestration — revision-bound contract relationship (D5-CAT-02).
//
// Validates that a contract relationship is bound to an exact revision: the
// evidence commit must match the revision commit, and required fields must be
// present. Unknown or stale relationships are rejected.

import type {
  ContractRelationship,
  ContractRelationshipEvidence,
} from '@agentic-sdlc-kit/contracts';
import { contractRelationshipSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface ContractRelationshipInput {
  readonly from: string;
  readonly to: string;
  readonly type: ContractRelationship['type'];
  readonly evidence: ContractRelationshipEvidence;
  readonly revision: ContractRelationship['revision'];
  readonly limitations?: readonly string[];
}

/**
 * Build a contract relationship from input, validating schema and revision binding.
 */
export function buildContractRelationship(
  input: ContractRelationshipInput,
): Result<ContractRelationship> {
  const candidate: ContractRelationship = {
    schemaVersion: 1,
    from: input.from,
    to: input.to,
    type: input.type,
    evidence: input.evidence,
    revision: input.revision,
    limitations: [...(input.limitations ?? [])],
  };

  const parsed = contractRelationshipSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`contract relationship invalid: ${parsed.error.message}`) };
  }

  if (input.evidence.commitSha !== input.revision.commitSha) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `contract relationship stale: evidence commit ${input.evidence.commitSha} does not match revision ${input.revision.commitSha}`,
      ),
    };
  }

  if (input.from === input.to) {
    return {
      ok: false,
      error: Errors.contractInvalid('contract relationship must connect two distinct components'),
    };
  }

  return { ok: true, value: parsed.data };
}

/**
 * Check whether a relationship is bound to a revision (commit + fingerprint).
 */
export function isRevisionBound(relationship: ContractRelationship): boolean {
  return (
    typeof relationship.revision.commitSha === 'string' &&
    relationship.revision.commitSha.length > 0 &&
    relationship.evidence.commitSha === relationship.revision.commitSha
  );
}
