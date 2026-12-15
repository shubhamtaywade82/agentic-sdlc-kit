// packages/contracts/src/control-plane/autonomy.ts
//
// SPEC §12 — risk-based autonomy and execution governance: the shared
// shapes for the central policy engine. The engine (core/autonomy) is
// deterministic over these facts; hosts supply the facts, the kit
// decides. Missing facts are never permission (PR-06).

import { z } from 'zod';
import type { RiskBand } from './schemas.js';

export const STRICTNESS_MODES = ['advisory', 'enforced', 'lockdown'] as const;
export type StrictnessMode = (typeof STRICTNESS_MODES)[number];

export const POLICY_RULE_IDS = [
  'POL-01', 'POL-02', 'POL-03', 'POL-04', 'POL-05', 'POL-06',
  'POL-07', 'POL-08', 'POL-09', 'POL-10', 'POL-11', 'POL-12',
] as const;
export type PolicyRuleId = (typeof POLICY_RULE_IDS)[number];

/** Rules whose DENY can never be downgraded, under any strictness. */
export const NEVER_DOWNGRADABLE: readonly PolicyRuleId[] = ['POL-08', 'POL-09', 'POL-10'];

export const AUTONOMY_VERDICTS = ['ALLOW', 'ASK', 'DENY'] as const;
export type AutonomyVerdict = (typeof AUTONOMY_VERDICTS)[number];

export const AUTONOMY_OPERATION_KINDS = [
  'read',
  'write',
  'http-request',
  'mutation-tool',
  'plan-advance',
  'dependency-change',
  'schema-change',
  'migration',
  'broad-refactor',
  'commit',
  'push',
  'pull-request',
  'release',
  'publish',
  'shared-service-change',
  'deploy',
  'destructive-data-op',
  'security-control-bypass',
] as const;
export type AutonomyOperationKind = (typeof AUTONOMY_OPERATION_KINDS)[number];

/** Rule-trigger facts. Absent means absent: the engine fails closed. */
export const AutonomyOperationSchema = z.object({
  kind: z.enum(AUTONOMY_OPERATION_KINDS),
  forcePushToProtectedBranch: z.boolean().optional(),
  withinContractPaths: z.boolean().optional(),
  payloadContainsSecret: z.boolean().optional(),
  privilegedMutation: z.boolean().optional(),
  hostAllowlisted: z.boolean().optional(),
  evidenceFresh: z.boolean().optional(),
  guardFailed: z.boolean().optional(),
  approvalRecorded: z.boolean().optional(),
  ownershipConflicts: z.boolean().optional(),
});
export type AutonomyOperation = z.infer<typeof AutonomyOperationSchema>;

export interface AutonomyContext {
  readonly strictness: StrictnessMode;
  /** From the task contract; the ceiling bounds autonomy (POL-09). */
  readonly ceiling: RiskBand;
  /** Read-only profile strips mutation tools (POL-07). */
  readonly readOnlyProfile?: boolean;
}

export interface AutonomyDecision {
  readonly verdict: AutonomyVerdict;
  readonly risk: RiskBand;
  readonly ruleIds: readonly PolicyRuleId[];
  /** The append-only audit line the caller journals verbatim. */
  readonly auditLine: string;
}
