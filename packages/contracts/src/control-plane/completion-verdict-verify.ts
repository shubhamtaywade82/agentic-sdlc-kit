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

import { createHash, createPublicKey, type KeyObject } from 'node:crypto';
import { canonicalizeJson } from '../canonical/canonical.js';
import { verifyLock } from '../canonical/sign.js';
import { JournalEventSchema, type JournalEvent } from '../observer/journal.js';
import {
  COMPLETION_VERDICT_JOURNAL_KIND,
  CompletionVerdictSchema,
  completionVerdictDigest,
  completionVerdictSigningPayload,
  type CompletionVerdict,
  type CompletionVerdictClaims,
} from './completion-verdict.js';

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
  /** keyId → Ed25519 public key (SPKI PEM), from trusted Kit config only: see readTrustedVerdictKeys. */
  readonly trustedKeys: Readonly<Record<string, string>>;
}

export type CompletionVerdictCheck =
  | { readonly ok: true; readonly claims: CompletionVerdictClaims }
  | { readonly ok: false; readonly reason: CompletionVerdictRefusal; readonly detail: string };

type Refusal = Extract<CompletionVerdictCheck, { ok: false }>;
const refuse = (reason: CompletionVerdictRefusal, detail: string): Refusal => ({ ok: false, reason, detail });

/** Kinds that only trace what Kit offered; they never move a task on. */
const TRACE_ONLY_KINDS: ReadonlySet<string> = new Set(['next.offered']);
/** Run-wide events that invalidate every earlier verdict of the run. */
const RUN_RESET_KINDS: ReadonlySet<string> = new Set([
  'workflow.started',
  'criteria.locked',
  'criteria.accepted',
  'control.pinned',
  'control.accepted',
]);

export function verifyCompletionVerdict(input: VerifyCompletionVerdictInput): CompletionVerdictCheck {
  const { journal } = input;
  if (journal?.status !== 'available' || !Array.isArray(journal.events)) {
    const why = journal?.status === 'unreachable' ? journal.reason : 'unknown journal read';
    return refuse('kit_unreachable', `Kit journal unavailable: ${why}`);
  }
  const parsed = CompletionVerdictSchema.safeParse(input.verdict);
  if (!parsed.success) return refuse('malformed_verdict', parsed.error.issues[0]?.message ?? 'invalid verdict');
  const verdict = parsed.data;
  const blank = blankExpectation(input.expected);
  if (blank) return refuse('missing_expectation', `expected.${blank} is blank`);
  return (
    checkSignature(verdict, input.trustedKeys) ??
    checkClaims(verdict.claims, input.expected) ??
    checkJournal(verdict, journal.events, journal.anchorHash) ??
    checkOutcome(verdict.claims)
  );
}

function blankExpectation(expected: CompletionVerdictExpectation): string | undefined {
  const fields = ['runId', 'taskId', 'workflow', 'acceptanceCriteriaHash', 'evidenceLedgerHash', 'codeStateHash'] as const;
  return fields.find((f) => typeof expected?.[f] !== 'string' || expected[f].trim() === '');
}

function trustedKey(pem: string): KeyObject | undefined {
  try {
    const key = createPublicKey(pem);
    return key.asymmetricKeyType === 'ed25519' ? key : undefined;
  } catch {
    return undefined;
  }
}

function checkSignature(verdict: CompletionVerdict, trustedKeys: Readonly<Record<string, string>>): Refusal | undefined {
  const keys = trustedKeys ?? {};
  if (Object.keys(keys).length === 0) return refuse('no_trusted_key', 'trusted Kit config names no verdict key');
  const { keyId } = verdict.claims;
  const pem = Object.hasOwn(keys, keyId) ? keys[keyId] : undefined;
  const key = typeof pem === 'string' ? trustedKey(pem) : undefined;
  if (!key) return refuse('untrusted_key', `key ${keyId} is not a trusted Ed25519 key`);
  const payload = completionVerdictSigningPayload(verdict);
  if (!verifyLock(payload, Buffer.from(verdict.signature, 'base64'), key)) {
    return refuse('bad_signature', `signature does not verify with key ${keyId}`);
  }
  return undefined;
}

function checkClaims(claims: CompletionVerdictClaims, expected: CompletionVerdictExpectation): Refusal | undefined {
  const pairs: Array<[keyof CompletionVerdictExpectation, CompletionVerdictRefusal]> = [
    ['runId', 'run_id_mismatch'],
    ['taskId', 'task_id_mismatch'],
    ['workflow', 'workflow_mismatch'],
    ['acceptanceCriteriaHash', 'acceptance_criteria_mismatch'],
    ['evidenceLedgerHash', 'evidence_ledger_mismatch'],
    ['codeStateHash', 'stale_code_state'],
  ];
  const hit = pairs.find(([field]) => claims[field] !== expected[field]);
  return hit ? refuse(hit[1], `verdict ${hit[0]} differs from what the gate observes`) : undefined;
}

/** SHA-256 over the canonical event without `hash`: the same rule as Kit's journal writer. */
export function journalEventDigest(event: Omit<JournalEvent, 'hash'>): string {
  return createHash('sha256').update(canonicalizeJson(event), 'utf8').digest('hex');
}

/** Parse and re-check the chain: schema, seq from 0, prevHash links, digests, one run. */
function parseChain(events: readonly unknown[], runId: string): JournalEvent[] | string {
  const chain: JournalEvent[] = [];
  let prevHash = 'GENESIS';
  for (const [i, raw] of events.entries()) {
    const parsed = JournalEventSchema.safeParse(raw);
    if (!parsed.success) return `event ${i} violates the journal contract`;
    const { hash, ...body } = parsed.data;
    if (body.seq !== i || body.prevHash !== prevHash) return `chain breaks at event ${i}`;
    if (journalEventDigest(body) !== hash) return `event ${i} hash does not match its content`;
    if (body.featureId !== runId) return `event ${i} belongs to run ${body.featureId}`;
    chain.push(parsed.data);
    prevHash = hash;
  }
  return chain.length === 0 ? 'journal is empty' : chain;
}

function checkJournal(verdict: CompletionVerdict, events: readonly unknown[], anchorHash: string): Refusal | undefined {
  const chain = parseChain(events, verdict.claims.runId);
  if (typeof chain === 'string') return refuse('journal_invalid', chain);
  if (chain[chain.length - 1]?.hash !== anchorHash) {
    return refuse('journal_truncated', 'the journal tail differs from the anchor Kit reported');
  }
  const { seq, eventHash } = verdict.journalRef;
  const entry = chain[seq];
  if (!entry) return refuse('journal_entry_missing', `journal has no event at seq ${seq}`);
  if (!entryRecords(entry, verdict.claims) || entry.hash !== eventHash) {
    return refuse('journal_entry_mismatch', `journal event ${seq} does not record this verdict`);
  }
  const later = chain.slice(seq + 1).find((e) => supersedes(e, verdict.claims));
  return later ? refuse('verdict_superseded', `journal event ${later.seq} (${later.kind}) came after the verdict`) : undefined;
}

function entryRecords(entry: JournalEvent, claims: CompletionVerdictClaims): boolean {
  return (
    entry.kind === COMPLETION_VERDICT_JOURNAL_KIND &&
    entry.taskId === claims.taskId &&
    entry.payload['verdictDigest'] === completionVerdictDigest(claims)
  );
}

function supersedes(event: JournalEvent, { runId, taskId }: CompletionVerdictClaims): boolean {
  if (RUN_RESET_KINDS.has(event.kind)) return true;
  if (TRACE_ONLY_KINDS.has(event.kind)) return false;
  // A run-scoped verdict (taskId === runId) speaks for every task, so any later work outdates it.
  return taskId === runId || event.taskId === taskId;
}

function checkOutcome(claims: CompletionVerdictClaims): CompletionVerdictCheck {
  if (claims.outcome !== 'pass') return refuse('kit_rejected_completion', 'Kit verdict outcome is fail');
  return { ok: true, claims };
}
