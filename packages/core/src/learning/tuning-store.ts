// packages/core/src/learning/tuning-store.ts
//
// PORT-7 (ADR-0039): the tuning proposal store. One JSON file under
// the state root (.ai-kit/state/tuning/proposals.json), one proposal
// per open rule, apply and keep human-only, every state transition journaled
// (tuning.applied/rejected/kept/reverted) — the same trust model as
// PORT-6's trail: a proposal never changes behavior until a human
// applies it, and the decision is tamper-evident.
//
// Rules of the loop (cursor-kit tune.py, ported):
//   - one APPLIED change at a time (maxConcurrent=1) so an effect can
//     be attributed; apply refuses while another is applied;
//   - apply requires --ref (the PR/commit where the human made the
//     change) and snapshots the baseline metrics at apply time;
//   - evaluate compares the baseline against runs completed AFTER
//     apply on the proposal's metric, and the quality guardrails
//     (first-pass drop, review-loop increase) can veto an improvement
//     as 'regressed quality';
//   - keep requires a usable evaluation (or --force); revert closes
//     the proposal — the ledger is append-only history, never edited.
//
// Implementation lives in learning/tuning-store/ (io, propose, decide, evaluate).
// This file keeps the public surface.

export { TUNING_JOURNAL_CHAIN, readTuningProposals, tuningProposalsPath } from './tuning-store/io.js';
export { proposeTuning, type ProposeInput } from './tuning-store/propose.js';
export { decideTuningProposal, keepBlockers, type DecisionInput } from './tuning-store/decide.js';
export { evaluateTuning } from './tuning-store/evaluate.js';
