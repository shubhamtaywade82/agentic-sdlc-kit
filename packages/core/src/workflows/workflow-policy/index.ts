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

export function isCompleteChainFor(kind: StoryKind | undefined, records: readonly { phase: TddPhase; status: string; verification?: { classification: string | null } }[]): boolean {
  const policy = workflowPolicyFor(kind);
  if (policy.requiresBaseline) {
    let sawBaseline = false;
    for (const r of records) {
      if (!sawBaseline && r.phase === 'baseline' && r.status === 'passed' && r.verification) sawBaseline = true;
      if (sawBaseline && r.phase === 'refactor' && r.status === 'passed') return true;
    }
    return false;
  }
  // Red -> Green -> Refactor
  let expectRed = true;
  let stage: 'green' | 'refactor' = 'green';
  for (const r of records) {
    if (expectRed) {
      if (r.phase === 'red' && r.status === 'failed' && r.verification?.classification === 'assertion') expectRed = false;
      continue;
    }
    if (r.phase === stage && r.status === 'passed' && r.verification && r.verification.classification === null) {
      if (stage === 'green') stage = 'refactor';
      else return true;
    }
  }
  return false;
}