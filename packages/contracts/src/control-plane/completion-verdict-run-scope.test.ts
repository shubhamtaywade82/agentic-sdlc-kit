// packages/contracts/src/control-plane/completion-verdict-run-scope.test.ts
//
// TK-02: one signed verdict covers a whole run (taskId === runId), so any
// later activity in the run must kill it. Task-scoped verdicts keep the
// TK-01 rule. Trusted keys come through the real trust-file reader.

import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { JournalEvent } from '../observer/journal.js';
import {
  COMPLETION_VERDICT_JOURNAL_KIND,
  completionVerdictDigest,
  completionVerdictSigningPayload,
  type CompletionVerdictClaims,
} from './completion-verdict.js';
import { journalEventDigest, verifyCompletionVerdict } from './completion-verdict-verify.js';
import {
  COMPLETION_VERDICT_TRUST_FILE,
  readTrustedVerdictKeys,
  verdictKeyId,
} from './verdict-trust.js';

const RUN_ID = 'feat-login';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');

type EventDraft = Pick<JournalEvent, 'kind'> & Partial<Pick<JournalEvent, 'taskId' | 'payload'>>;

function append(events: JournalEvent[], draft: EventDraft): JournalEvent {
  const body: Omit<JournalEvent, 'hash'> = {
    schemaVersion: 1,
    seq: events.length,
    ts: '2026-12-20T09:10:00.000Z',
    featureId: RUN_ID,
    actor: { kind: 'kit' },
    payload: {},
    prevHash: events.at(-1)?.hash ?? 'GENESIS',
    ...draft,
  };
  const event: JournalEvent = { ...body, hash: journalEventDigest(body) };
  events.push(event);
  return event;
}

/** Issue a passing verdict for `taskId`, journal `later` after it, and verify. */
function verifyAfter(configDir: string, taskId: string, later: readonly EventDraft[]) {
  const events: JournalEvent[] = [];
  append(events, { kind: 'workflow.started' });
  const finalized = append(events, { kind: 'workflow.finalized', payload: { ok: true } });
  const claims: CompletionVerdictClaims = {
    runId: RUN_ID,
    taskId,
    workflow: 'feature',
    outcome: 'pass',
    acceptanceCriteriaHash: 'a'.repeat(64),
    evidenceLedgerHash: finalized.hash,
    codeStateHash: `sha256:${'c'.repeat(64)}`,
    issuedAt: '2026-12-20T09:30:00.000Z',
    keyId: verdictKeyId(publicKey),
  };
  const payload = { verdictDigest: completionVerdictDigest(claims), outcome: claims.outcome };
  const entry = append(events, { kind: COMPLETION_VERDICT_JOURNAL_KIND, taskId, payload });
  const unsigned = {
    schemaVersion: 1 as const,
    claims,
    journalRef: { seq: entry.seq, eventHash: entry.hash },
  };
  const signature = sign(
    null,
    Buffer.from(completionVerdictSigningPayload(unsigned)),
    privateKey,
  ).toString('base64');
  for (const draft of later) append(events, draft);
  return verifyCompletionVerdict({
    verdict: { ...unsigned, signature },
    expected: claims,
    journal: { status: 'available', events, anchorHash: events.at(-1)!.hash },
    trustedKeys: readTrustedVerdictKeys(configDir),
  });
}

const SUPERSEDED = { ok: false, reason: 'verdict_superseded' };
const NEXT_OFFERED: EventDraft = { kind: 'next.offered', payload: { kind: 'run.completed' } };
const OTHER_TASK_PHASE: EventDraft = {
  kind: 'phase.recorded',
  taskId: 'T2',
  payload: { phase: 'red' },
};
const FAILED_FINALIZE: EventDraft = { kind: 'workflow.finalized', payload: { ok: false } };

let configDir: string;

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), 'verdict-run-scope-'));
  mkdirSync(join(configDir, 'keys'));
  const pem = publicKey.export({ type: 'spki', format: 'pem' });
  const trusted = JSON.stringify({ [verdictKeyId(publicKey)]: pem });
  writeFileSync(join(configDir, 'keys', COMPLETION_VERDICT_TRUST_FILE), trusted, { mode: 0o600 });
});

afterEach(() => rmSync(configDir, { recursive: true, force: true }));

describe('verifyCompletionVerdict with keys from the trust file', () => {
  it('refuses with no_trusted_key when the trust file is gone', () => {
    rmSync(join(configDir, 'keys', COMPLETION_VERDICT_TRUST_FILE));
    expect(verifyAfter(configDir, RUN_ID, [])).toMatchObject({
      ok: false,
      reason: 'no_trusted_key',
    });
  });
});

describe('verifyCompletionVerdict: a run-scoped verdict', () => {
  it('is accepted while it is the last thing that happened', () => {
    expect(verifyAfter(configDir, RUN_ID, []).ok).toBe(true);
  });

  it('survives next.offered, which only traces what Kit offered', () => {
    expect(
      verifyAfter(configDir, RUN_ID, [NEXT_OFFERED, { ...NEXT_OFFERED, taskId: 'T2' }]).ok,
    ).toBe(true);
  });

  it('is superseded by a later phase on any task', () => {
    expect(verifyAfter(configDir, RUN_ID, [OTHER_TASK_PHASE])).toMatchObject(SUPERSEDED);
  });

  it('is superseded by a later failed finalize, even behind a next.offered', () => {
    expect(verifyAfter(configDir, RUN_ID, [NEXT_OFFERED, FAILED_FINALIZE])).toMatchObject(
      SUPERSEDED,
    );
  });
});

describe('verifyCompletionVerdict: a task-scoped verdict is unchanged', () => {
  it('survives work on another task and a later finalize', () => {
    expect(verifyAfter(configDir, 'T1', [NEXT_OFFERED, OTHER_TASK_PHASE, FAILED_FINALIZE]).ok).toBe(
      true,
    );
  });

  it('is still superseded by later work on its own task', () => {
    expect(verifyAfter(configDir, 'T1', [{ ...OTHER_TASK_PHASE, taskId: 'T1' }])).toMatchObject(
      SUPERSEDED,
    );
  });
});
