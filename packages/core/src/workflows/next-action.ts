// packages/core/src/workflows/next-action.ts
//
// Host-driven agent protocol (ADR-0021 §2): compute the bounded
// machine-readable answer to "what is the next action?" for a feature
// run. This is the surface behind `kit next --json` — the single entry
// point a Tier C host (Cursor, AGY, CI, any terminal-capable agent)
// needs to drive the whole workflow:
//
//     loop: kit next --json  ->  act (write test / implement / refactor)
//           ->  kit feature <id> <phase> <task>  ->  repeat
//
// Derivation rules (fail closed, like every kit gate):
//   - No run state        -> feature.start (status pending).
//   - Run state exists    -> the plan is loaded to resolve the task's
//                            own verification command (ADR-0018 P1). A
//                            plan we cannot load is an ERROR, not a
//                            guess: the run state and plan have
//                            diverged and phase verification would fail
//                            closed anyway.
//   - First incomplete
//     task in execution
//     order               -> task.<phase> for the task's current phase.
//   - Last attempt rejected -> recoveryHint (feedback) while the policy
//                            allows it and attempts remain; otherwise a
//                            blockingQuestion explains why not (item 1).
//   - All tasks completed -> feature.verify; or run.completed when the
//                            journal records a passed final verification.
//                            A missing/unreadable journal falls back to
//                            feature.verify — honest and safe, because
//                            verification is idempotent.
//
// `advisoryLessons` on a task action carries the engineering rules that
// apply to the task's planned files (ADR-0023 §3). Lessons are guidance
// only: they never authorize or waive a phase. Other actions carry none.
// An invalid constitution fails the call rather than hiding rules.
//
// Implementation lives in workflows/next-action/ (compute, run, actions,
// profile-budget, journal-verdict, list). This file keeps the public surface.

export type { NextActionOptions } from './next-action/types.js';
export { computeNextAction } from './next-action/compute.js';
export { listFeatureRunStates, type ActiveFeatureRun } from './next-action/list.js';
