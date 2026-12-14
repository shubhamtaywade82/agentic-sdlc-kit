// packages/contracts/src/control-plane/task-contract.ts
//
// SPEC §7.1.1 — `task-contract/1`: the intake contract every task enters
// the workflow with. Objective and testable acceptance criteria are
// required up front; autonomy flags bound what the agent may do without
// further approval; amendments are append-only and human-approved.

import { z } from 'zod';
import { RiskBandSchema } from './schemas.js';

const CONTRACT_VERSION = 1 as const;

export const TASK_CONTRACT_TYPES = [
  'BUG_FIX',
  'FEATURE',
  'REFACTOR',
  'ARCHITECTURE',
  'SECURITY',
  'TESTING',
  'RESEARCH',
  'MAINTENANCE',
  'EVOLUTION',
  'INCIDENT',
] as const;
export type TaskContractType = (typeof TASK_CONTRACT_TYPES)[number];

export const ContractAmendmentSchema = z.object({
  approved_by: z.string().min(1),
  reason: z.string().min(1),
  recorded_at: z.string().min(1),
});
export type ContractAmendment = z.infer<typeof ContractAmendmentSchema>;

export const ContractAutonomySchema = z.object({
  implementation: z.enum(['allowed', 'analysis_only']),
  local_tests: z.enum(['allowed', 'forbidden']),
  git_commit: z.enum(['allowed', 'policy_controlled', 'forbidden']),
  git_push: z.enum(['approval_required', 'forbidden']),
  deployment: z.enum(['approval_required', 'forbidden']),
});
export type ContractAutonomy = z.infer<typeof ContractAutonomySchema>;

export const TaskContractSchema = z.object({
  schemaVersion: z.literal(CONTRACT_VERSION).default(CONTRACT_VERSION),
  id: z.string().regex(/^NEM-[A-Za-z0-9-]+$/, 'id must match NEM-<slug>'),
  type: z.enum(TASK_CONTRACT_TYPES),
  title: z.string().min(1),
  objective: z.string().min(1),
  acceptance_criteria: z.array(z.string().min(1)).min(1),
  constraints: z.array(z.string().min(1)).default([]),
  non_goals: z.array(z.string().min(1)).default([]),
  autonomy: ContractAutonomySchema,
  autonomy_ceiling: RiskBandSchema.optional(),
  relevant_paths: z.array(z.string().min(1)).default([]),
  amendments: z.array(ContractAmendmentSchema).default([]),
});
export type TaskContract = z.infer<typeof TaskContractSchema>;
