// packages/contracts/src/control-plane/completion-verdict-verify.ts
//
// TK-01: the one public check a completion gate runs on a Kit verdict.
// Pure and fail closed: anything it cannot check is refused, each refusal
// with its own reason, in this order:
//
//   kit_unreachable      the gate could not read the Kit journal (D5:
//                        refused in every mode, see completion-gate-mode.ts)
//   malformed_verdict    not a schema-valid verdict (a bare "approved",
//                        a missing, blank or extra field, a bad hash)
//   missing_expectation  the gate passed a blank value to compare against
//   no_trusted_key / untrusted_key / bad_signature
//                        Kit did not sign these exact claims with a key
//                        that trusted Kit config names
//   *_mismatch, stale_code_state
//                        the claims are not about what the gate observes
//   journal_invalid / journal_truncated
//                        the journal Kit reported does not hold together
//   journal_entry_missing / journal_entry_mismatch
//                        no `completion.verdict` event records this digest
//   verdict_superseded   the task, run or criteria moved on after the verdict
//   kit_rejected_completion
//                        a genuine verdict whose outcome is `fail`
//
// Honest limits. The gate supplies `expected` from its own observations
// and `trustedKeys` from trusted Kit config; this function cannot tell
// whether either was itself tampered with. A caller that holds Kit's
// private key and can rewrite the whole journal can still forge; key
// custody is a Kit concern (KIT-LOCK-*), outside this contract.

import { createHash } from 'node:crypto';
import { canonicalizeJson } from '../canonical/canonical.js';
import type { JournalEvent } from '../observer/journal.js';
import type { CompletionVerdict, CompletionVerdictClaims } from './completion-verdict.js';

export const COMPLETION_VERDICT_REFUSALS = [
  'kit_unreachable',
  'malformed_verdict',
  'missing_expectation',
  'no_trusted_key',
  'untrusted_key',
  'bad_signature',
  'run_id_mismatch',
  'task_id_mismatch',
  'workflow_mismatch',
  'acceptance_criteria_mismatch',
  'evidence_ledger_mismatch',
  'stale_code_state',
  'journal_invalid',
  'journal_truncated',
  'journal_entry_missing',
  'journal_entry_mismatch',
  'verdict_superseded',
  'kit_rejected_completion',
] as const;
export type CompletionVerdictRefusal = (typeof COMPLETION_VERDICT_REFUSALS)[number];

/** What the gate itself observes for the task it is about to complete. */
export interface CompletionVerdictExpectation {
  readonly runId: string;
  readonly taskId: string;
  readonly workflow: string;
  readonly acceptanceCriteriaHash: string;
  readonly evidenceLedgerHash: string;
  /** Computed by the gate now, so a verdict taken on older code is stale. */
  readonly codeStateHash: string;
}

/** The run's journal as Kit reported it, or why it could not be read. */
export type KitJournalRead =
  | { readonly status: 'available'; readonly events: readonly unknown[]; readonly anchorHash: string }
  | { readonly status: 'unreachable'; readonly reason: string };

export interface VerifyCompletionVerdictInput {
  readonly verdict: unknown;
  readonly expected: CompletionVerdictExpectation;
  readonly journal: KitJournalRead;
  /** keyId → Ed25519 public key (SPKI PEM), from trusted Kit config only. */
  readonly trustedKeys: Readonly<Record<string, string>>;
}

export type CompletionVerdictCheck =
  | { readonly ok: true; readonly claims: CompletionVerdictClaims }
  | { readonly ok: false; readonly reason: CompletionVerdictRefusal; readonly detail: string };

export function verifyCompletionVerdict(input: VerifyCompletionVerdictInput): CompletionVerdictCheck {
  // RED STUB (TK-01): trusts the caller, like the uncalled Nexum gate does today.
  const claims = (input.verdict as CompletionVerdict | undefined)?.claims as CompletionVerdictClaims;
  return { ok: true, claims };
}

/** SHA-256 over the canonical event without `hash`. */
export function journalEventDigest(event: Omit<JournalEvent, 'hash'>): string {
  return createHash('sha256').update(canonicalizeJson(event), 'utf8').digest('hex');
}
