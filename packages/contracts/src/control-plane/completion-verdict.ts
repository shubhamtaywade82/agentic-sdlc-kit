// packages/contracts/src/control-plane/completion-verdict.ts
//
// TK-01: the Kit completion verdict, the one input a completion gate may
// trust for a Kit-governed task.
//
// A caller-made "approved" is worthless to the gate: anyone can type it.
// So the verdict is Kit's signed statement about one task of one run, and
// it is bound to the Kit journal:
//
//   1. Kit computes the claims (run, task, workflow, outcome and the three
//      hashes the gate will compare: acceptance criteria, evidence ledger,
//      code state).
//   2. Kit appends a `completion.verdict` journal event for the task whose
//      payload carries `verdictDigest` = SHA-256 of the canonical claims.
//   3. Kit signs {schemaVersion, claims, journalRef} with its Ed25519 key,
//      where journalRef names that event's seq and hash.
//
// `verifyCompletionVerdict` (completion-verdict-verify.ts) checks all
// three against what the gate observes, the journal Kit reports and the
// public keys trusted Kit config names. Issuing the verdict is TK-02;
// consuming it in Nexum's completion gate is TK-04.

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalizeJson } from '../canonical/canonical.js';
import { WorkflowModeSchema } from '../workflow/workflow.js';

export const COMPLETION_VERDICT_SCHEMA_VERSION = 1 as const;

/** The journal event kind that records a verdict (observer/journal.ts). */
export const COMPLETION_VERDICT_JOURNAL_KIND = 'completion.verdict' as const;

/** A value that names something: never empty and never only whitespace. */
const NonBlankSchema = z.string().regex(/^\S(?:.*\S)?$/s, 'expected a non-blank value without padding');

/** SHA-256 hex, bare (criteria lock, evidence ledger) or `sha256:`-prefixed (canonical fingerprint). */
export const CompletionDigestSchema = z
  .string()
  .regex(/^(?:sha256:)?[0-9a-f]{64}$/, 'expected a SHA-256 hex digest, optionally prefixed sha256:');

const Hash64Schema = z.string().regex(/^[0-9a-f]{64}$/, 'expected 64 lowercase hex chars');

export const CompletionVerdictOutcomeSchema = z.enum(['pass', 'fail']);
export type CompletionVerdictOutcome = z.infer<typeof CompletionVerdictOutcomeSchema>;

export const CompletionVerdictClaimsSchema = z
  .object({
    /** The Kit feature run (== journal featureId). */
    runId: NonBlankSchema,
    /** Kit decides completion per run, so the verdict it issues sets taskId = runId to cover every task. */
    taskId: NonBlankSchema,
    workflow: WorkflowModeSchema,
    /** `fail` is a genuine Kit verdict that refuses completion; it is never upgraded. */
    outcome: CompletionVerdictOutcomeSchema,
    /** The criteria hash Kit locked for the task (criteria-lock.json). */
    acceptanceCriteriaHash: CompletionDigestSchema,
    /** The evidence ledger Kit accepted for the task. */
    evidenceLedgerHash: CompletionDigestSchema,
    /** The code state the evidence was taken on (canonical fingerprint). */
    codeStateHash: CompletionDigestSchema,
    /** ISO 8601 time Kit issued the verdict. */
    issuedAt: NonBlankSchema,
    /** Names the Kit signing key; the verifier looks it up in trusted config, never in the verdict. */
    keyId: NonBlankSchema,
  })
  .strict();
export type CompletionVerdictClaims = z.infer<typeof CompletionVerdictClaimsSchema>;

export const CompletionVerdictJournalRefSchema = z
  .object({
    /** Seq of the `completion.verdict` event in the run's journal. */
    seq: z.number().int().nonnegative(),
    /** That event's hash. */
    eventHash: Hash64Schema,
  })
  .strict();
export type CompletionVerdictJournalRef = z.infer<typeof CompletionVerdictJournalRefSchema>;

export const CompletionVerdictSchema = z
  .object({
    schemaVersion: z.literal(COMPLETION_VERDICT_SCHEMA_VERSION),
    claims: CompletionVerdictClaimsSchema,
    journalRef: CompletionVerdictJournalRefSchema,
    /** Base64 Ed25519 signature over completionVerdictSigningPayload(). */
    signature: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/, 'expected a base64 signature'),
  })
  .strict();
export type CompletionVerdict = z.infer<typeof CompletionVerdictSchema>;

/** The verdict without its signature: what Kit signs. */
export type UnsignedCompletionVerdict = Omit<CompletionVerdict, 'signature'>;

/** SHA-256 hex over the canonical claims: the value the journal event records as `verdictDigest`. */
export function completionVerdictDigest(claims: CompletionVerdictClaims): string {
  return createHash('sha256').update(canonicalizeJson(claims), 'utf8').digest('hex');
}

/** The exact bytes Kit signs and the verifier checks: canonical {schemaVersion, claims, journalRef}. */
export function completionVerdictSigningPayload(verdict: UnsignedCompletionVerdict): string {
  const { schemaVersion, claims, journalRef } = verdict;
  return canonicalizeJson({ schemaVersion, claims, journalRef });
}

// --- ADR-0053 §3: Kit completion verdict (governance authority) ---
//
// The Kit owns governance authority: only the Kit can authorize
// completion of a Kit-governed task. This contract defines what the
// Kit returns from `kit journal <ID> --verify --json` so that hosts
// (Nexum, mods) can evaluate the completion gate.
//
// The host (Nexum) calls `kit journal <ID> --verify --json` and
// checks the returned verdict. The Kit computes:
//   - acceptanceCriteriaHash: hash of the locked acceptance criteria
//   - evidenceLedgerHash: hash of the last journal event
//   - codeStateHash: hash of the current working tree
//   - verdict: "approved" | "rejected" | "pending"
//
// The host MUST NOT complete a Kit-governed task unless verdict === "approved"
// and all three hashes match the locked state.

export const KitCompletionVerdictSchema = z.strictObject({
  schemaVersion: z.literal(COMPLETION_VERDICT_SCHEMA_VERSION),
  /** The feature/run ID the Kit owns. */
  runId: NonBlankSchema,
  /** Hash of the locked acceptance criteria. */
  acceptanceCriteriaHash: CompletionDigestSchema,
  /** Hash of the last journal event (evidence ledger). */
  evidenceLedgerHash: CompletionDigestSchema,
  /** Hash of the current working tree (code state). */
  codeStateHash: CompletionDigestSchema,
  /** The Kit's verdict on whether completion is authorized. */
  verdict: z.enum(['approved', 'rejected', 'pending']),
  /** Human-readable reason for the verdict. */
  reason: z.string().min(1),
  /** When the verdict was computed. */
  computedAt: z.string().min(1),
});
export type KitCompletionVerdict = z.infer<typeof KitCompletionVerdictSchema>;

export const kitCompletionVerdictSchema = KitCompletionVerdictSchema;
