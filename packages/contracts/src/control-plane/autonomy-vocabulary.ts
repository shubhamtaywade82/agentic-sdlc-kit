// packages/contracts/src/control-plane/autonomy-vocabulary.ts
//
// SPEC §12 — the autonomy vocabulary: operation kinds, verdicts, strictness
// modes, rule ids and the never-downgradable set, plus the engine's context
// and decision shapes. Published on its own subpath,
// @agentic-sdlc-kit/contracts/autonomy, so the policy engine can be loaded
// (and bundled into an installed hook) without zod or the rest of the
// contracts root.
//
// Invariant: this module has no runtime imports. It is the single definition
// of these values; autonomy.ts and the contracts root re-export it, and the
// operation schema validates against it.

import type { RiskBand } from './schemas.js';

export type { RiskBand } from './schemas.js';
export type { AutonomyOperation } from './autonomy.js';

export const STRICTNESS_MODES = ['advisory', 'enforced', 'lockdown'] as const;
export type StrictnessMode = (typeof STRICTNESS_MODES)[number];

export const POLICY_RULE_IDS = [
  'POL-01',
  'POL-02',
  'POL-03',
  'POL-04',
  'POL-05',
  'POL-06',
  'POL-07',
  'POL-08',
  'POL-09',
  'POL-10',
  'POL-11',
  'POL-12',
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
