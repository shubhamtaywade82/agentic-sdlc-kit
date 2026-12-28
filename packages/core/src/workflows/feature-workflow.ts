// packages/core/src/workflows/feature-workflow.ts
//
// Phase-driven incremental feature workflow (ADR-0018).
//
// The agent — not the workflow — writes tests and implementations.
// The workflow is a phase driver: each `red` / `green` / `refactor`
// invocation runs real verification, records evidence into a persisted
// run state, and advances the TDD state machine only when the phase
// invariant holds:
//
//   red      verification MUST fail (the test targets missing behavior)
//   green    verification MUST pass (after real agent implementation)
//   refactor verification MUST pass again (behavior preserved)
//
// Completion is evidence-gated: the one-shot `runFeatureWorkflow`
// audits the persisted chain and fails with `TDD evidence missing`
// when any task lacks a complete Red -> Green -> Refactor chain.
//
// Implementation lives in ./feature-workflow/. This entry point keeps the
// public surface stable for importers.

export type {
  FeatureRunReport,
  FeatureWorkflowOptions,
  RedExceptionRequest,
  StrengthPhaseOverrides,
  StrengthPhaseRequest,
  TddPhaseRequest,
} from './feature-workflow/types.js';
export { getFeatureRunState } from './feature-workflow/context.js';
export { staleCompletedTaskIds } from './feature-workflow/stale-tasks.js';
export { hasCompleteChain } from './feature-workflow/chain.js';
export { startFeatureRun } from './feature-workflow/start.js';
export { runTddPhase } from './feature-workflow/tdd-phase.js';
export { runStrengthPhase } from './feature-workflow/strength-phase.js';
export { finalizeFeatureRun, runFeatureWorkflow } from './feature-workflow/finalize.js';
export { AUTOMATIC_APPROVER, recordRedException, redExceptionBlockers } from './feature-workflow/red-exception.js';
