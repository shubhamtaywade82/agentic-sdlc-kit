// packages/core/src/workflows/journal.ts
//
// Hash-chained execution journal (ADR-0021 §3): append-only, per-run
// event log at .ai-kit/journal/feature-runs/<featureId>.jsonl.
//
// Chain rule (contracts/src/observer/journal.ts): every event's `hash`
// is SHA-256 over the canonical serialization of the event without its
// `hash` field; `prevHash` links to the previous event ('GENESIS' for
// seq 0). `verifyJournal` recomputes the chain and reports the first
// violation: a gap, a reordering, a mutation, or a bad digest.
//
// The journal is observability, NEVER authority:
//   - an event never authorizes anything and never substitutes for
//     evidence records (the evidence gate in feature-workflow.ts is the
//     sole authority for phase advancement);
//   - journal write failures NEVER block the workflow — callers receive
//     an error Result and continue (the run-observer invariant:
//     telemetry must not block the chain);
//   - payload strings are re-redacted defensively at the boundary
//     (callers pass pre-redacted evidence; the journal assumes nothing).
//
// Cross-process serialization: appends take the shared directory lock
// beside the journal (locking/directory-lock.ts). The lock is
// observability infrastructure: when it cannot be acquired within its
// bounded wait, the append fails as a Result and the workflow continues.

export type { JournalAppendInput, JournalVerification } from './journal/types.js';
export { journalPath, journalAnchorPath } from './journal/paths.js';
export { canonicalize } from './journal/digest.js';
export { appendJournalEvent } from './journal/append.js';
export { readJournal, verifyJournal } from './journal/verify.js';
