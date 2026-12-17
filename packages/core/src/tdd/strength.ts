// packages/core/src/tdd/strength.ts
//
// Test-strength measurement for the TDD evidence chain (ADR-0022).
//
// The TDD machine proves a test failed and then passed; it does not
// prove the test would catch a regression. This module runs the
// stack's mutation tool under a HARD BUDGET, parses its reported
// score, and produces a `StrengthEvidence` record for the journal
// and the run state.
//
// Design invariants:
//   - The budget is a hard cap: a mutation run that exceeds budgetMs
//     is killed and recorded as `incomplete` — verify never hangs.
//   - The executor is injectable: offline tests supply a fake; the
//     default runs the tool with shell:false like every kit command.
//   - Parsing is per-tool and testable offline: fixture output →
//     expected score. An unparsable report is `incomplete`, never a
//     fabricated score.
//   - `scope: diff` restricts mutation to the task's likely files
//     (from the plan) so per-task cycles stay fast; `scope: suite`
//     mutates the tool's whole target set.
//
// Implementation lives in tdd/strength/ (types, tool-spec, parsers, command,
// evidence, executor, run). This file keeps the public surface.

export type {
  MutationScoreParse,
  MutationToolSpec,
  StrengthExecutor,
  StrengthRunRequest,
} from './strength/types.js';
export { mutationToolForStack } from './strength/tool-spec.js';
export { parseMutationScore } from './strength/parsers.js';
export { buildStrengthCommand } from './strength/command.js';
export { runStrengthCheck } from './strength/run.js';
