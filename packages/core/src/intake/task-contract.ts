// packages/core/src/intake/task-contract.ts
//
// SPEC §7.1.1 — the intake contract's validation and amendment rules.
//
// Amendments are append-only, human-approved, and audit-recorded; the
// acceptance criteria are immutable after intake (a criteria change is a
// new contract, not an edit). The reducer is pure: the source contract
// is never mutated.

import {
  ContractAmendmentSchema,
  Errors,
  TaskContractSchema,
  type ContractAmendment,
  type ContractAutonomy,
  type RiskBand,
  type Result,
  type TaskContract,
} from '@agentic-sdlc-kit/contracts';

export function validateTaskContract(input: unknown): Result<TaskContract> {
  const parsed = TaskContractSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.');
    return {
      ok: false,
      error: Errors.contractInvalid(
        `invalid task contract: ${field || 'unknown field'} ${first?.message ?? ''}`.trim(),
      ),
    };
  }
  return { ok: true, value: parsed.data };
}

/** What an amendment may change. Acceptance criteria are not on the list. */
export interface ContractChanges {
  readonly title?: string;
  readonly objective?: string;
  readonly constraints?: readonly string[];
  readonly nonGoals?: readonly string[];
  readonly relevantPaths?: readonly string[];
  readonly autonomy?: ContractAutonomy;
  readonly autonomyCeiling?: RiskBand;
}

export interface ContractAmendmentRequest {
  readonly approvedBy: string;
  readonly reason: string;
  readonly recordedAt: string;
  readonly changes?: ContractChanges;
}

function refuseUnlessPositive(value: string, field: string): string | null {
  return value.trim() === '' ? field : null;
}

export function amendTaskContract(
  contract: TaskContract,
  request: ContractAmendmentRequest | unknown,
): Result<TaskContract> {
  // Fail closed for untyped callers: criteria changes are refused even
  // when smuggled in through an excess property.
  const rawChanges = (request as { changes?: Record<string, unknown> })?.changes ?? {};
  if ('acceptance_criteria' in rawChanges || 'acceptanceCriteria' in rawChanges) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        'task contract amendments must not change acceptance criteria — open a new contract instead (§11.2)',
      ),
    };
  }

  const approval = ContractAmendmentSchema.safeParse({
    approved_by: (request as ContractAmendmentRequest)?.approvedBy,
    reason: (request as ContractAmendmentRequest)?.reason,
    recorded_at: (request as ContractAmendmentRequest)?.recordedAt,
  });
  if (!approval.success) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        'task contract amendments require a non-empty approver, reason, and recorded-at (§7.1.1)',
      ),
    };
  }
  const emptyField =
    refuseUnlessPositive((request as ContractAmendmentRequest).approvedBy ?? '', 'approved_by') ??
    refuseUnlessPositive((request as ContractAmendmentRequest).reason ?? '', 'reason');
  if (emptyField !== null) {
    return { ok: false, error: Errors.contractInvalid(`amendment field '${emptyField}' must not be empty`) };
  }

  const changes = (request as ContractAmendmentRequest).changes ?? {};
  const amended: TaskContract = {
    ...contract,
    ...(changes.title !== undefined ? { title: changes.title } : {}),
    ...(changes.objective !== undefined ? { objective: changes.objective } : {}),
    ...(changes.constraints !== undefined ? { constraints: [...changes.constraints] } : {}),
    ...(changes.nonGoals !== undefined ? { non_goals: [...changes.nonGoals] } : {}),
    ...(changes.relevantPaths !== undefined ? { relevant_paths: [...changes.relevantPaths] } : {}),
    ...(changes.autonomy !== undefined ? { autonomy: changes.autonomy } : {}),
    ...(changes.autonomyCeiling !== undefined ? { autonomy_ceiling: changes.autonomyCeiling } : {}),
    amendments: [...contract.amendments, approval.data as ContractAmendment],
  };

  // An amendment that would invalidate the contract is refused, not saved.
  const revalidated = validateTaskContract(amended);
  if (!revalidated.ok) return revalidated;
  return { ok: true, value: revalidated.value };
}
