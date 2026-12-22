// packages/contracts/src/control-plane/autonomy.ts
//
// SPEC §12 — risk-based autonomy and execution governance: the shared
// shapes for the central policy engine. The engine (core/autonomy) is
// deterministic over these facts; hosts supply the facts, the kit
// decides. Missing facts are never permission (PR-06).
//
// The vocabulary (kinds, verdicts, modes, rule ids, never-downgradable set,
// context and decision shapes) lives in autonomy-vocabulary.ts, which has no
// runtime imports and is published as @agentic-sdlc-kit/contracts/autonomy.
// This module adds the zod schema and re-exports the vocabulary unchanged.

import { z } from 'zod';
import { AUTONOMY_OPERATION_KINDS } from './autonomy-vocabulary.js';

export {
  AUTONOMY_CEILINGS,
  AUTONOMY_OPERATION_KINDS,
  AUTONOMY_VERDICTS,
  AUTONOMY_CEILING_TO_RISK_BAND,
  NEVER_DOWNGRADABLE,
  POLICY_RULE_IDS,
  STRICTNESS_MODES,
  autonomyCeilingToRiskBand,
} from './autonomy-vocabulary.js';
export type {
  AutonomyCeiling,
  AutonomyContext,
  AutonomyDecision,
  AutonomyOperationKind,
  AutonomyVerdict,
  PolicyRuleId,
  StrictnessMode,
} from './autonomy-vocabulary.js';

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
