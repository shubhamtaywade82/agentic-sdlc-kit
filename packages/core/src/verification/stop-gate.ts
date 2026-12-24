// packages/core/src/verification/stop-gate.ts
//
// PORT-2 (from the cursor-kit synthesis): the stop-hook quality gate.
// On agent stop, run the active project's verification commands (test,
// lint, typecheck — build opt-in), feed the last slice of the failures
// back to the model as one message, digest failure output so a
// DIFFERENT failure counts as progress and an identical one does not,
// and skip the whole gate when the tree+commands fingerprint is
// unchanged since the last recorded attempt (stop-gate.py:135-162 in
// the cursor kit; the portable equivalent on the kit's substrate).
//
// Honest scope (ADR-0034): the kit runs the checks through the same
// argv-array, shell:false, bounded runner as every other gate, and it
// decides the FEEDBACK — but the host's stop-hook contract decides
// whether the block takes effect. The Claude plugin registers the
// classic Stop command hook (the official mods turn.complete is
// observe-only), which supports { decision: 'block', reason } on stdout
// and exit 0; `kit stop-gate --stop-hook` emits exactly that.
//
// The gate NEVER invents authority the phase gates do not have: it does
// not journal, does not change run state, and a stop-gate pass is NOT
// phase evidence. It is the between-phases temporal coverage the phase
// gates structurally cannot provide (they run when the agent calls
// them; the stop hook runs when the agent STOPS).
//
// This file is the public barrel. The implementation lives in
// ./stop-gate/ (types, digest, plan, fingerprint, record, checks,
// feedback, run, session-start); the export surface below is unchanged.

export {
  STOP_GATE_CATEGORIES,
  STOP_GATE_FEEDBACK_CAP,
  STOP_GATE_MAX_ATTEMPTS,
} from './stop-gate/types.js';
export type {
  StopGateCategory,
  StopGateCheckResult,
  StopGateOutcome,
  StopGateProgress,
  StopGateRecord,
} from './stop-gate/types.js';
export { fingerprintTree } from './stop-gate/fingerprint.js';
export { stopGateCategories, stopGateCommands } from './stop-gate/plan.js';
export { readStopGateRecord, stopGateRecordPath } from './stop-gate/record.js';
export { formatStopGateFeedback } from './stop-gate/feedback.js';
export { runStopGate } from './stop-gate/run.js';
export { recordStopGateSessionStart } from './stop-gate/session-start.js';
export type { StopGatePreexistingMode } from './stop-gate/run.js';
export { readStopGateBaseline, stopGateBaselinePath } from './stop-gate/baseline.js';
export type { StopGateBaseline } from './stop-gate/baseline.js';
