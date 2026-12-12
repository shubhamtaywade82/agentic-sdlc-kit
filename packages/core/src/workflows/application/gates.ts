// packages/core/src/workflows/application/gates.ts
//
// NEMESIS v1.0.0 §6.4 / T1.1 — the gates that guard application
// transitions and the validation that makes a missing gate fatal.
//
// The mapping is deliberately explicit: a stage may not inherit the
// previous stage's gate, and a gate result is never inferred from the
// presence of an artifact.

import {
  Errors,
  GateResultSchema,
  type ApplicationStage,
  type GateId,
  type GateResult,
  type Result,
} from '@agentic-sdlc-kit/contracts';

/**
 * Gates required to leave each stage. Mapping and rationale live in
 * ADR-0046 §3; `scaffolding` is internal to ST-06 EXECUTION and adds no
 * gate of its own.
 */
export const STAGE_ADVANCE_GATES: Readonly<Record<ApplicationStage, readonly GateId[]>> = {
  intake: ['G-INTAKE'],
  discovery: ['G-DISCOVERY'],
  requirements: ['G-SPEC'],
  architecture: ['G-SPEC'],
  planning: ['G-PLAN', 'G-APPROVAL'],
  scaffolding: [],
  implementation: ['G-EXEC'],
  verification: ['G-VERIFY'],
  review: ['G-REVIEW', 'G-INTEGRATION'],
  release: [],
};

export function requiredGatesForAdvance(stage: ApplicationStage): readonly GateId[] {
  return STAGE_ADVANCE_GATES[stage];
}

/**
 * Validate that every required gate is present, schema-valid, and PASS.
 * Missing and invalid results are the same failure: the transition stops.
 */
export function validateGateResults(
  required: readonly GateId[],
  provided: readonly GateResult[] | undefined,
): Result<true> {
  for (const gateId of required) {
    const candidate = provided?.find((gate) => gate.gateId === gateId);
    if (candidate === undefined) {
      return {
        ok: false,
        error: Errors.contractInvalid(`missing gate result: ${gateId}`, { gateId }),
      };
    }

    const parsed = GateResultSchema.safeParse(candidate);
    if (!parsed.success) {
      return {
        ok: false,
        error: Errors.contractInvalid(`invalid gate result: ${gateId}`, {
          gateId,
          issues: parsed.error.issues.map((issue) => issue.message),
        }),
      };
    }

    if (parsed.data.verdict !== 'PASS') {
      return {
        ok: false,
        error: Errors.contractInvalid(`gate ${gateId} returned ${parsed.data.verdict}`, {
          gateId,
          verdict: parsed.data.verdict,
        }),
      };
    }

    if (Number.isNaN(Date.parse(parsed.data.evaluatedAt))) {
      return {
        ok: false,
        error: Errors.contractInvalid(`gate ${gateId} has an invalid evaluatedAt`, { gateId }),
      };
    }
  }

  return { ok: true, value: true };
}
