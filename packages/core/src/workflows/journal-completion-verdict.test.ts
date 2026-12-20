// packages/core/src/workflows/journal-completion-verdict.test.ts
//
// TK-01 cross-check: the contracts verify function re-checks the Kit
// journal chain itself, so its digest must agree with the journal writer in
// core byte for byte. This test writes a real journal with core's writer
// (redaction included), then verifies a verdict bound to it with the
// contracts function. If the two serializations ever drift, a genuine
// verdict is refused here first.

import { generateKeyPairSync, sign } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPLETION_VERDICT_JOURNAL_KIND,
  COMPLETION_VERDICT_SCHEMA_VERSION,
  completionVerdictDigest,
  completionVerdictSigningPayload,
  verifyCompletionVerdict,
  type CompletionVerdictClaims,
} from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent, readJournal, verifyJournal } from './journal.js';

const RUN = 'FEATURE-TK01';
const hex64 = (c: string): string => c.repeat(64);

const claims: CompletionVerdictClaims = {
  runId: RUN,
  taskId: 'T1',
  workflow: 'feature',
  outcome: 'pass',
  acceptanceCriteriaHash: hex64('a'),
  evidenceLedgerHash: hex64('b'),
  codeStateHash: `sha256:${hex64('c')}`,
  issuedAt: '2026-12-20T09:30:00.000Z',
  keyId: 'kit-default',
};

async function writeRun(root: string): Promise<void> {
  const actor = { kind: 'kit' } as const;
  const started = await appendJournalEvent(root, { featureId: RUN, kind: 'workflow.started', actor, payload: { taskCount: 1 } });
  expect(started.ok).toBe(true);
  const entry = await appendJournalEvent(root, {
    featureId: RUN,
    taskId: 'T1',
    kind: COMPLETION_VERDICT_JOURNAL_KIND,
    actor,
    payload: { verdictDigest: completionVerdictDigest(claims), outcome: claims.outcome },
  });
  expect(entry.ok).toBe(true);
}

describe('contracts verifyCompletionVerdict against a journal written by core', () => {
  it('accepts a verdict bound to a completion.verdict entry the core writer appended', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-verdict-'));
    await writeRun(root);
    const read = await readJournal(root, RUN);
    const verified = await verifyJournal(root, RUN);
    expect(read.ok && verified.ok).toBe(true);
    if (!read.ok || !verified.ok) return;
    const entry = read.value[read.value.length - 1]!;
    expect(entry.payload['verdictDigest']).toBe(completionVerdictDigest(claims));

    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const unsigned = {
      schemaVersion: COMPLETION_VERDICT_SCHEMA_VERSION,
      claims,
      journalRef: { seq: entry.seq, eventHash: entry.hash },
    };
    const signature = sign(null, Buffer.from(completionVerdictSigningPayload(unsigned), 'utf8'), privateKey);
    const result = verifyCompletionVerdict({
      verdict: { ...unsigned, signature: signature.toString('base64') },
      expected: {
        runId: RUN,
        taskId: 'T1',
        workflow: 'feature',
        acceptanceCriteriaHash: claims.acceptanceCriteriaHash,
        evidenceLedgerHash: claims.evidenceLedgerHash,
        codeStateHash: claims.codeStateHash,
      },
      journal: { status: 'available', events: read.value, anchorHash: verified.value.anchorHash ?? '' },
      trustedKeys: { 'kit-default': publicKey.export({ type: 'spki', format: 'pem' }).toString() },
    });
    expect(result).toEqual({ ok: true, claims });
  });
});
