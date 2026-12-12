// packages/contracts/src/application/application-gates.ts
//
// Gate result contract (NEMESIS v1.0.0 §6.4, T1.1).
//
// A transition may only advance when the gate that guards it reports PASS
// with evidence. A gate is never inferred from a stage's name or from an
// earlier success; callers must supply the result for the exact gate they
// are crossing.

import { z } from 'zod';

export const GATE_IDS = [
  'G-PREFLIGHT',
  'G-INTAKE',
  'G-DISCOVERY',
  'G-SPEC',
  'G-PLAN',
  'G-APPROVAL',
  'G-EXEC',
  'G-VERIFY',
  'G-REVIEW',
  'G-INTEGRATION',
  'G-RELEASE',
  'G-RELEASED',
  'G-RETRO',
] as const;

export const GateIdSchema = z.enum(GATE_IDS);
export type GateId = z.infer<typeof GateIdSchema>;

export const GATE_VERDICTS = ['PASS', 'BLOCKED'] as const;
export const GateVerdictSchema = z.enum(GATE_VERDICTS);
export type GateVerdict = z.infer<typeof GateVerdictSchema>;

export const GateResultSchema = z.object({
  gateId: GateIdSchema,
  verdict: GateVerdictSchema,
  // A PASS without evidence is not a gate result; it is an assertion.
  evidence: z.array(z.string().min(1)).min(1),
  evaluatedAt: z.string().min(1),
});

export type GateResult = z.infer<typeof GateResultSchema>;
