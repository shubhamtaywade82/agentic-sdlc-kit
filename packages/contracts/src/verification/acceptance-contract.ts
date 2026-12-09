// packages/contracts/src/verification/acceptance-contract.ts
//
// Protected acceptance contract schema (RAILS_CAPABILITY_SPEC §4 S1).
// Prevents later tickets from silently weakening earlier tests or breaking
// established compatibility facts while keeping the suite green.

import { z } from 'zod';

export const ACCEPTANCE_CONTRACT_SCHEMA_VERSION = 1 as const;

export const CompatibilityFactSchema = z.object({
  id: z.string().min(1),
  subject: z.string().min(1),
  expected: z.array(z.string()),
});
export type CompatibilityFact = z.infer<typeof CompatibilityFactSchema>;

export const AcceptanceContractSchema = z.object({
  schemaVersion: z
    .literal(ACCEPTANCE_CONTRACT_SCHEMA_VERSION)
    .default(ACCEPTANCE_CONTRACT_SCHEMA_VERSION),
  ticket: z.string().min(1),
  baseCommit: z.string().min(4),
  protectedTests: z.array(z.string().min(1)),
  compatibility: z.array(CompatibilityFactSchema).default([]),
});
export type AcceptanceContract = z.infer<typeof AcceptanceContractSchema>;

export const ContractViolationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('deleted-file'), path: z.string() }),
  z.object({ kind: z.literal('deleted-example'), path: z.string(), name: z.string() }),
  z.object({
    kind: z.literal('changed-assertion'),
    path: z.string(),
    line: z.number().int().positive(),
    before: z.string(),
    after: z.string(),
  }),
  z.object({
    kind: z.literal('compatibility-changed'),
    factId: z.string(),
    missing: z.array(z.string()),
    added: z.array(z.string()),
  }),
  z.object({ kind: z.literal('unapproved-contract-edit'), path: z.string() }),
  z.object({ kind: z.literal('missing-base-commit'), ticket: z.string(), baseCommit: z.string() }),
]);
export type ContractViolation = z.infer<typeof ContractViolationSchema>;

export const ContractVerdictSchema = z.object({
  status: z.enum(['pass', 'fail', 'needs-approval', 'infra_error']),
  violations: z.array(ContractViolationSchema),
});
export type ContractVerdict = z.infer<typeof ContractVerdictSchema>;
