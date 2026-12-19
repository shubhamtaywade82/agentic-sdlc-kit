// packages/core/src/workflows/workflow-policy/index.ts
//
// Single, deterministic workflow policy derived from the locked plan's
// storyKind (ADR-0041, Workstream D). Every consumer of phase transitions,
// completion predicates and next-action output reads from here so the policy
// cannot drift between modes.

import type { StoryKind } from '@agentic-sdlc-kit/contracts';
import type { TddPhase } from '../../tdd/cycle.js';

export type WorkflowKind = StoryKind | 'legacy';

export interface WorkflowPolicy {
  readonly kind: WorkflowKind;
  /** Ordered phases the task must traverse. */
  readonly phases: readonly TddPhase[];
  /** True when the task requires a full-project verification baseline before structural changes. */
  readonly requiresBaseline: boolean;
  /** True when the task requires full-project verification after the change. */
  readonly requiresPostVerification: boolean;
}

const FEATURE_PHASES: readonly TddPhase[] = ['red', 'green', 'refactor', 'completed'];
const REFACTOR_PHASES: readonly TddPhase[] = ['baseline', 'refactor', 'completed'];

export function workflowPolicyFor(kind: StoryKind | undefined): WorkflowPolicy {
  switch (kind) {
    case 'refactor':
      return { kind: 'refactor', phases: REFACTOR_PHASES, requiresBaseline: true, requiresPostVerification: true };
    case 'feature':
    case 'bugfix':
    case 'change':
    case 'chore':
      return { kind: kind ?? 'legacy', phases: FEATURE_PHASES, requiresBaseline: false, requiresPostVerification: false };
    default:
      // Legacy plans without storyKind retain the original TDD workflow.
      return { kind: 'legacy', phases: FEATURE_PHASES, requiresBaseline: false, requiresPostVerification: false };
  }
}

export function initialPhaseFor(kind: StoryKind | undefined): TddPhase {
  return workflowPolicyFor(kind).phases[0] ?? 'red';
}

/** The fields of a persisted phase record the completion chain reads. */
export interface ChainRecord {
  readonly phase: TddPhase;
  readonly status: string;
  readonly verification?: { readonly classification: string | null };
}

/** A verified pass: the check ran (verification present) and exited clean (classification null). */
function isVerifiedPass(r: ChainRecord, phase: TddPhase): boolean {
  return r.phase === phase && r.status === 'passed' && r.verification !== undefined && r.verification.classification === null;
}

/**
 * KIT-025: the one completion-chain predicate (ADR-0041). The completion gate and the strength gate read
 * it through `hasCompleteChain`, so the chain cannot drift between them.
 *
 * - requiresBaseline (refactor): a verified Baseline pass, then a verified Refactor pass. No Red, and a
 *   red exception does not stand in for the baseline.
 * - otherwise: Red (failed, classified `assertion`), then a verified Green pass, then a verified Refactor
 *   pass — or, with a recorded human-approved red exception (SPEC §7.6), Green then Refactor.
 */
export function isCompleteChainFor(
  kind: StoryKind | undefined,
  records: readonly ChainRecord[],
  redException = false,
): boolean {
  const policy = workflowPolicyFor(kind);
  if (policy.requiresBaseline) {
    let sawBaseline = false;
    for (const r of records) {
      if (!sawBaseline) {
        if (isVerifiedPass(r, 'baseline')) sawBaseline = true;
        continue;
      }
      if (isVerifiedPass(r, 'refactor')) return true;
    }
    return false;
  }
  let expectRed = !redException;
  let stage: 'green' | 'refactor' = 'green';
  for (const r of records) {
    if (expectRed) {
      if (r.phase === 'red' && r.status === 'failed' && r.verification?.classification === 'assertion') expectRed = false;
      continue;
    }
    if (isVerifiedPass(r, stage)) {
      if (stage === 'green') stage = 'refactor';
      else return true;
    }
  }
  return false;
}
