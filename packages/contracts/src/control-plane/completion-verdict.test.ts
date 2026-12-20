// packages/contracts/src/control-plane/completion-verdict.test.ts
//
// TK-01: the Kit completion verdict and its public verify function.
//
// The builder below plays Kit's part (TK-02 will do it for real): a
// journal whose last entry records the verdict, and a verdict signed with
// a Kit key. Each test then breaks one binding and expects a refusal with
// its own reason. The seam is the public verify function: it catches a
// forged, tampered, stale or unbound verdict, and misses how Kit fills
// the hashes (TK-02's tests own that).

import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalizeJson } from '../canonical/canonical.js';
import { JournalEventKindSchema, type JournalEvent } from '../observer/journal.js';
import {
  COMPLETION_VERDICT_JOURNAL_KIND,
  COMPLETION_VERDICT_SCHEMA_VERSION,
  completionVerdictDigest,
  completionVerdictSigningPayload,
  type CompletionVerdict,
  type CompletionVerdictClaims,
} from './completion-verdict.js';
import {
  verifyCompletionVerdict,
  type CompletionVerdictExpectation,
  type KitJournalRead,
} from './completion-verdict-verify.js';

const hex = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const RUN_ID = 'feat-login';
const TASK_ID = 'T1';
const KEY_ID = 'kit-default';

function newKey(): { publicPem: string; privateKey: KeyObject } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publicPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(), privateKey };
}

function baseClaims(over: Partial<CompletionVerdictClaims> = {}): CompletionVerdictClaims {
  return {
    runId: RUN_ID,
    taskId: TASK_ID,
    workflow: 'feature',
    outcome: 'pass',
    acceptanceCriteriaHash: hex('criteria'),
    evidenceLedgerHash: hex('evidence'),
    codeStateHash: `sha256:${hex('code')}`,
    issuedAt: '2026-12-20T09:30:00.000Z',
    keyId: KEY_ID,
    ...over,
  };
}

function expectationFor(claims: CompletionVerdictClaims): CompletionVerdictExpectation {
  const { runId, taskId, workflow, acceptanceCriteriaHash, evidenceLedgerHash, codeStateHash } = claims;
  return { runId, taskId, workflow, acceptanceCriteriaHash, evidenceLedgerHash, codeStateHash };
}

type EventDraft = Pick<JournalEvent, 'kind' | 'payload'> & { taskId?: string };

/** Append `draft` to `events` with a correct seq, prevHash and digest, as Kit's journal writer does. */
function appendEvent(events: JournalEvent[], draft: EventDraft, featureId = RUN_ID): JournalEvent {
  const prev = events[events.length - 1];
  const body: Omit<JournalEvent, 'hash'> = {
    schemaVersion: 1,
    seq: events.length,
    ts: `2026-12-20T09:${String(10 + events.length).padStart(2, '0')}:00.000Z`,
    featureId,
    ...(draft.taskId !== undefined ? { taskId: draft.taskId } : {}),
    kind: draft.kind,
    actor: { kind: 'kit' },
    payload: draft.payload,
    prevHash: prev ? prev.hash : 'GENESIS',
  };
  const event: JournalEvent = { ...body, hash: hex(canonicalizeJson(body)) };
  events.push(event);
  return event;
}

function signVerdict(
  claims: CompletionVerdictClaims,
  journalRef: CompletionVerdict['journalRef'],
  privateKey: KeyObject,
): CompletionVerdict {
  const unsigned = { schemaVersion: COMPLETION_VERDICT_SCHEMA_VERSION, claims, journalRef };
  const signature = sign(null, Buffer.from(completionVerdictSigningPayload(unsigned), 'utf8'), privateKey);
  return { ...unsigned, signature: signature.toString('base64') };
}

interface Scenario {
  readonly verdict: CompletionVerdict;
  readonly events: JournalEvent[];
  readonly journal: KitJournalRead;
  readonly trustedKeys: Readonly<Record<string, string>>;
  readonly expected: CompletionVerdictExpectation;
  readonly privateKey: KeyObject;
}

/** A run that started, went green, and got a Kit verdict as its last journal entry. */
function issuedScenario(over: Partial<CompletionVerdictClaims> = {}): Scenario {
  const { publicPem, privateKey } = newKey();
  const claims = baseClaims(over);
  const events: JournalEvent[] = [];
  appendEvent(events, { kind: 'workflow.started', payload: {} });
  appendEvent(events, { kind: 'phase.recorded', taskId: claims.taskId, payload: { phase: 'green' } });
  const entry = appendEvent(events, {
    kind: COMPLETION_VERDICT_JOURNAL_KIND,
    taskId: claims.taskId,
    payload: { verdictDigest: completionVerdictDigest(claims), outcome: claims.outcome },
  });
  const verdict = signVerdict(claims, { seq: entry.seq, eventHash: entry.hash }, privateKey);
  return {
    verdict,
    events,
    journal: { status: 'available', events, anchorHash: entry.hash },
    trustedKeys: { [KEY_ID]: publicPem },
    expected: expectationFor(claims),
    privateKey,
  };
}

/** The journal as Kit would report it after `events` grew. */
function journalOf(events: JournalEvent[]): KitJournalRead {
  return { status: 'available', events, anchorHash: events[events.length - 1]?.hash ?? '' };
}

function check(s: Scenario, over: Partial<Parameters<typeof verifyCompletionVerdict>[0]> = {}) {
  return verifyCompletionVerdict({
    verdict: s.verdict,
    expected: s.expected,
    journal: s.journal,
    trustedKeys: s.trustedKeys,
    ...over,
  });
}

function expectRefused(result: ReturnType<typeof verifyCompletionVerdict>, reason: string): void {
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.reason).toBe(reason);
}

describe('verifyCompletionVerdict: a verdict Kit issued and journaled', () => {
  it('accepts it when every hash, the journal entry and the signature agree', () => {
    const s = issuedScenario();
    const result = check(s);
    expect(result).toEqual({ ok: true, claims: s.verdict.claims });
  });

  it('refuses a Kit verdict whose outcome is fail, after checking it is genuine', () => {
    expectRefused(check(issuedScenario({ outcome: 'fail' })), 'kit_rejected_completion');
  });
});

describe('verifyCompletionVerdict: Kit unreachable (D5, fail closed)', () => {
  it('refuses when the Kit journal cannot be read, even for a genuine verdict', () => {
    const s = issuedScenario();
    const result = check(s, { journal: { status: 'unreachable', reason: 'kit CLI not found' } });
    expectRefused(result, 'kit_unreachable');
  });

  it('refuses a journal read of an unknown shape', () => {
    expectRefused(check(issuedScenario(), { journal: { status: 'maybe' } as unknown as KitJournalRead }), 'kit_unreachable');
  });
});

describe('verifyCompletionVerdict: caller-made or forged verdicts', () => {
  it('refuses a bare caller "approved" value', () => {
    expectRefused(check(issuedScenario(), { verdict: 'approved' }), 'malformed_verdict');
  });

  it('refuses a verdict signed by a key Kit config does not trust', () => {
    const s = issuedScenario();
    const forged = signVerdict(s.verdict.claims, s.verdict.journalRef, newKey().privateKey);
    expectRefused(check(s, { verdict: forged }), 'bad_signature');
  });

  it('refuses a verdict whose claims were edited after signing (fail turned into pass)', () => {
    const s = issuedScenario({ outcome: 'fail' });
    const edited = { ...s.verdict, claims: { ...s.verdict.claims, outcome: 'pass' as const } };
    expectRefused(check(s, { verdict: edited }), 'bad_signature');
  });

  it('refuses a signed verdict with no matching journal entry (a caller signing with a stolen key still needs the journal)', () => {
    const s = issuedScenario();
    const events = s.events.slice(0, 2);
    const unjournaled = signVerdict(s.verdict.claims, { seq: 2, eventHash: 'a'.repeat(64) }, s.privateKey);
    expectRefused(check(s, { verdict: unjournaled, journal: journalOf(events) }), 'journal_entry_missing');
  });

  it('refuses a verdict pointing at a journal entry of another kind', () => {
    const s = issuedScenario();
    const green = s.events[1]!;
    const misbound = signVerdict(s.verdict.claims, { seq: green.seq, eventHash: green.hash }, s.privateKey);
    expectRefused(check(s, { verdict: misbound, journal: journalOf(s.events.slice(0, 2)) }), 'journal_entry_mismatch');
  });

  it('refuses when the journal entry records a different verdict digest', () => {
    const s = issuedScenario();
    const events = s.events.slice(0, 2);
    const entry = appendEvent(events, {
      kind: COMPLETION_VERDICT_JOURNAL_KIND,
      taskId: TASK_ID,
      payload: { verdictDigest: completionVerdictDigest(baseClaims({ outcome: 'fail' })), outcome: 'fail' },
    });
    const verdict = signVerdict(s.verdict.claims, { seq: entry.seq, eventHash: entry.hash }, s.privateKey);
    expectRefused(check(s, { verdict, journal: journalOf(events) }), 'journal_entry_mismatch');
  });

  it('refuses when the journal entry hash in the verdict does not match the entry', () => {
    const s = issuedScenario();
    const wrongRef = signVerdict(s.verdict.claims, { seq: 2, eventHash: 'b'.repeat(64) }, s.privateKey);
    expectRefused(check(s, { verdict: wrongRef }), 'journal_entry_mismatch');
  });

  it('refuses when no trusted key is configured', () => {
    expectRefused(check(issuedScenario(), { trustedKeys: {} }), 'no_trusted_key');
  });

  it('refuses a verdict naming a key id that is not trusted', () => {
    const s = issuedScenario({ keyId: 'someone-else' });
    expectRefused(check(s), 'untrusted_key');
  });

  it('refuses a trusted key entry that is not an Ed25519 public key', () => {
    const s = issuedScenario();
    expectRefused(check(s, { trustedKeys: { [KEY_ID]: 'not a pem' } }), 'untrusted_key');
  });
});

describe('verifyCompletionVerdict: mismatches against what the gate observes', () => {
  const cases: Array<[keyof CompletionVerdictExpectation, string, string]> = [
    ['runId', 'feat-other', 'run_id_mismatch'],
    ['taskId', 'T2', 'task_id_mismatch'],
    ['workflow', 'fix', 'workflow_mismatch'],
    ['acceptanceCriteriaHash', 'c'.repeat(64), 'acceptance_criteria_mismatch'],
    ['evidenceLedgerHash', 'd'.repeat(64), 'evidence_ledger_mismatch'],
    ['codeStateHash', `sha256:${'e'.repeat(64)}`, 'stale_code_state'],
  ];
  for (const [field, value, reason] of cases) {
    it(`refuses a ${field} mismatch with ${reason}`, () => {
      const s = issuedScenario();
      expectRefused(check(s, { expected: { ...s.expected, [field]: value } }), reason);
    });
  }
});

describe('verifyCompletionVerdict: missing and empty values', () => {
  it('refuses a verdict with a claim removed', () => {
    const s = issuedScenario();
    const { evidenceLedgerHash: _drop, ...claims } = s.verdict.claims;
    expectRefused(check(s, { verdict: { ...s.verdict, claims } }), 'malformed_verdict');
  });

  it('refuses a verdict with an empty signature', () => {
    const s = issuedScenario();
    expectRefused(check(s, { verdict: { ...s.verdict, signature: '' } }), 'malformed_verdict');
  });

  it('refuses a verdict with an unknown extra field', () => {
    const s = issuedScenario();
    expectRefused(check(s, { verdict: { ...s.verdict, approved: true } }), 'malformed_verdict');
  });

  it('refuses whitespace-only ids in the verdict', () => {
    const s = issuedScenario();
    const blank = signVerdict({ ...s.verdict.claims, taskId: '   ' }, s.verdict.journalRef, s.privateKey);
    expectRefused(check(s, { verdict: blank }), 'malformed_verdict');
  });

  it('refuses when the gate passes an empty expectation (two blanks never match)', () => {
    const s = issuedScenario();
    expectRefused(check(s, { expected: { ...s.expected, codeStateHash: '' } }), 'missing_expectation');
  });

  it('refuses a hash that is not a SHA-256 digest', () => {
    const s = issuedScenario();
    const bad = signVerdict({ ...s.verdict.claims, acceptanceCriteriaHash: 'abc' }, s.verdict.journalRef, s.privateKey);
    expectRefused(check(s, { verdict: bad }), 'malformed_verdict');
  });
});

describe('verifyCompletionVerdict: journal integrity', () => {
  it('refuses a journal whose earlier event was edited', () => {
    const s = issuedScenario();
    const events = s.events.map((e) => ({ ...e }));
    events[1] = { ...events[1]!, payload: { phase: 'red' } };
    expectRefused(check(s, { journal: journalOf(events) }), 'journal_invalid');
  });

  it('refuses a journal with a gap in seq', () => {
    const s = issuedScenario();
    const events = [s.events[0]!, s.events[2]!];
    expectRefused(check(s, { journal: { status: 'available', events, anchorHash: s.events[2]!.hash } }), 'journal_invalid');
  });

  it('refuses a journal that belongs to another run', () => {
    const s = issuedScenario();
    const other: JournalEvent[] = [];
    appendEvent(other, { kind: 'workflow.started', payload: {} }, 'feat-other');
    const events = [...other];
    expectRefused(check(s, { journal: journalOf(events) }), 'journal_invalid');
  });

  it('refuses when the anchor Kit reports is not the last event (tail truncated)', () => {
    const s = issuedScenario();
    const result = check(s, { journal: { status: 'available', events: s.events, anchorHash: 'f'.repeat(64) } });
    expectRefused(result, 'journal_truncated');
  });

  it('refuses an empty journal', () => {
    expectRefused(check(issuedScenario(), { journal: { status: 'available', events: [], anchorHash: '' } }), 'journal_invalid');
  });
});

describe('verifyCompletionVerdict: stale verdicts', () => {
  it('refuses a verdict after the task was re-delegated (later activity on the task)', () => {
    const s = issuedScenario();
    const events = [...s.events];
    appendEvent(events, { kind: 'phase.recorded', taskId: TASK_ID, payload: { phase: 'red' } });
    expectRefused(check(s, { journal: journalOf(events) }), 'verdict_superseded');
  });

  it('refuses a verdict after the run restarted', () => {
    const s = issuedScenario();
    const events = [...s.events];
    appendEvent(events, { kind: 'workflow.started', payload: {} });
    expectRefused(check(s, { journal: journalOf(events) }), 'verdict_superseded');
  });

  it('refuses a verdict after the criteria were re-locked', () => {
    const s = issuedScenario();
    const events = [...s.events];
    appendEvent(events, { kind: 'criteria.accepted', payload: {} });
    expectRefused(check(s, { journal: journalOf(events) }), 'verdict_superseded');
  });

  it('refuses an older verdict once Kit journaled a newer one for the task', () => {
    const s = issuedScenario();
    const events = [...s.events];
    appendEvent(events, {
      kind: COMPLETION_VERDICT_JOURNAL_KIND,
      taskId: TASK_ID,
      payload: { verdictDigest: completionVerdictDigest(s.verdict.claims), outcome: 'pass' },
    });
    expectRefused(check(s, { journal: journalOf(events) }), 'verdict_superseded');
  });

  it('still accepts after trace-only events or work on another task', () => {
    const s = issuedScenario();
    const events = [...s.events];
    appendEvent(events, { kind: 'next.offered', taskId: TASK_ID, payload: {} });
    appendEvent(events, { kind: 'phase.recorded', taskId: 'T2', payload: { phase: 'red' } });
    expect(check(s, { journal: journalOf(events) }).ok).toBe(true);
  });
});

describe('completionVerdictDigest', () => {
  it('is key-order independent and changes with any claim', () => {
    const claims = baseClaims();
    const reordered = Object.fromEntries(Object.entries(claims).reverse()) as typeof claims;
    expect(completionVerdictDigest(reordered)).toBe(completionVerdictDigest(claims));
    expect(completionVerdictDigest({ ...claims, taskId: 'T2' })).not.toBe(completionVerdictDigest(claims));
    expect(completionVerdictDigest(claims)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('journal contract', () => {
  it('accepts the completion.verdict event kind that binds a verdict', () => {
    expect(JournalEventKindSchema.safeParse(COMPLETION_VERDICT_JOURNAL_KIND).success).toBe(true);
  });
});
