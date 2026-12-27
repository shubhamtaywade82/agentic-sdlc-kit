// packages/core/src/work/issue-completion-verdict.ts
//
// TK-02: Kit's signed statement that final verification ran and what it found. One verdict covers the
// whole run, because Kit decides completion per run.
//
// The journal event is appended before the verdict is signed, since the signature covers that event's
// hash. A crash in between therefore leaves an event without a verdict, which no gate accepts.

import { randomUUID, type KeyObject } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  COMPLETION_VERDICT_JOURNAL_KIND,
  COMPLETION_VERDICT_SCHEMA_VERSION,
  completionVerdictDigest,
  completionVerdictSigningPayload,
  signLock,
  type CompletionVerdict,
  type CompletionVerdictClaims,
  type CompletionVerdictJournalRef,
  type JournalEvent,
  type Result,
  type VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import {
  accountVerdictSigner,
  ignoredVerdictKeysNote,
  loadVerdictSigner,
  type VerdictSigner,
} from '../config/verdict-key.js';
import { appendJournalEvent } from '../workflows/journal/append.js';
import { kitStateRoot } from '../workflows/state-root.js';
import { assertSafeIdSegment } from '../workflows/tdd-run-store.js';
import { codeStateFingerprint, criteriaHash, ledgerHash, refused } from './completion-verdict.js';

export interface VerdictRun {
  readonly projectRoot: string;
  readonly featureId: string;
  readonly userConfigDir?: string;
}

/** Taken before the completion gates read anything, so an edit after a gate shows as a change. */
export interface PreVerificationState {
  readonly acceptanceCriteriaHash: string;
  readonly codeStateHash: string;
  readonly journalTailHash: string;
}

export interface FinalVerification {
  readonly before: Result<PreVerificationState>;
  /** The `workflow.finalized` event, or why it was not journaled. */
  readonly finalized: Result<JournalEvent>;
  readonly verification: Pick<VerificationReport, 'status'>;
}

/** Whether a signed verdict was issued, and why or why not. It never changes the verify result. */
export interface CompletionVerdictReport {
  readonly status: 'issued' | 'not_configured' | 'not_issued';
  readonly reason: string;
}

/** Where the run's latest signed verdict is stored. */
export function completionVerdictPath(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(kitStateRoot(projectRoot), 'state', 'verdicts', `${featureId}.json`);
}

/** The state to compare against once verification has run. Never throws: it runs on every verify. */
export async function recordPreVerificationState(
  run: VerdictRun,
): Promise<Result<PreVerificationState>> {
  try {
    // Fingerprinting reads every work file, which a run that cannot be signed must not pay for.
    if (signerFor(run).status !== 'ready') {
      return refused('there was no usable signing key when verification started');
    }
    return await preVerificationState(run);
  } catch (err) {
    return refused((err as Error).message);
  }
}

function signerFor(run: VerdictRun): VerdictSigner {
  return run.userConfigDir === undefined ? accountVerdictSigner() : loadVerdictSigner(run.userConfigDir);
}

async function preVerificationState(run: VerdictRun): Promise<Result<PreVerificationState>> {
  const journalTail = await ledgerHash(run.projectRoot, run.featureId);
  if (!journalTail.ok) return journalTail;
  const criteria = await criteriaHash(run.projectRoot, run.featureId);
  if (!criteria.ok) return criteria;
  const codeState = await codeStateFingerprint(run.projectRoot);
  if (!codeState.ok) return codeState;
  return {
    ok: true,
    value: {
      acceptanceCriteriaHash: criteria.value,
      codeStateHash: codeState.value,
      journalTailHash: journalTail.value,
    },
  };
}

/** Journals, signs and stores the run's verdict. Never throws: every failure is reported as not issued. */
export async function issueCompletionVerdict(
  run: VerdictRun,
  final: FinalVerification,
): Promise<CompletionVerdictReport> {
  try {
    const signer = signerFor(run);
    if (signer.status !== 'ready') return unusableSigner(signer);
    const claims = await verdictClaims(run, final, signer.keyId);
    if (!claims.ok) return notIssued(claims.error.message);
    const journalRef = await journalVerdict(run.projectRoot, claims.value);
    if (!journalRef.ok) return notIssued(journalRef.error.message);
    const verdict = signVerdict(claims.value, journalRef.value, signer.privateKey);
    await storeVerdict(completionVerdictPath(run.projectRoot, run.featureId), verdict);
    return { status: 'issued', reason: `signed '${claims.value.outcome}' with ${signer.keyId}` };
  } catch (err) {
    return notIssued((err as Error).message);
  }
}

function notIssued(reason: string): CompletionVerdictReport {
  return { status: 'not_issued', reason };
}

function unusableSigner(
  signer: Exclude<VerdictSigner, { status: 'ready' }>,
): CompletionVerdictReport {
  if (signer.status === 'not_configured') {
    return {
      status: 'not_configured',
      reason: ignoredVerdictKeysNote() ?? 'no signing key; a human can create one with `kit verdict-key rotate`',
    };
  }
  if (signer.status === 'untrusted') return notIssued(`signing key ${signer.keyId} is not trusted`);
  return notIssued(`signing key refused: ${signer.reason}`);
}

/** Why the run moved between the gates and now, or undefined when only `workflow.finalized` was added. */
async function movedSince(
  run: VerdictRun,
  before: PreVerificationState,
  finalized: JournalEvent,
): Promise<Result<never> | undefined> {
  if (finalized.prevHash !== before.journalTailHash) {
    return refused('the journal changed while verification ran');
  }
  const codeState = await codeStateFingerprint(run.projectRoot);
  if (!codeState.ok) return codeState;
  if (codeState.value !== before.codeStateHash) {
    return refused('files changed while verification ran');
  }
  // An append reads only the last line, so it does not notice an earlier one that was rewritten.
  const ledger = await ledgerHash(run.projectRoot, run.featureId);
  if (!ledger.ok)
    return refused(`the journal changed while verification ran: ${ledger.error.message}`);
  return undefined;
}

/** The claims Kit can stand behind, or a refusal when the run moved while verification ran. */
async function verdictClaims(
  run: VerdictRun,
  { before, finalized, verification }: FinalVerification,
  keyId: string,
): Promise<Result<CompletionVerdictClaims>> {
  if (verification.status === 'blocked') return refused('final verification was blocked');
  if (!before.ok) return before;
  if (!finalized.ok) return finalized;
  const moved = await movedSince(run, before.value, finalized.value);
  if (moved !== undefined) return moved;
  const claims: CompletionVerdictClaims = {
    runId: run.featureId,
    taskId: run.featureId,
    // `kit fix` runs the same engine and the run does not record which command started it.
    workflow: 'feature',
    outcome: verification.status === 'passed' ? 'pass' : 'fail',
    acceptanceCriteriaHash: before.value.acceptanceCriteriaHash,
    evidenceLedgerHash: finalized.value.hash,
    codeStateHash: before.value.codeStateHash,
    issuedAt: new Date().toISOString(),
    keyId,
  };
  return { ok: true, value: claims };
}

async function journalVerdict(
  projectRoot: string,
  claims: CompletionVerdictClaims,
): Promise<Result<CompletionVerdictJournalRef>> {
  const appended = await appendJournalEvent(projectRoot, {
    featureId: claims.runId,
    taskId: claims.taskId,
    kind: COMPLETION_VERDICT_JOURNAL_KIND,
    actor: { kind: 'kit' },
    payload: { verdictDigest: completionVerdictDigest(claims), outcome: claims.outcome },
  });
  if (!appended.ok) return appended;
  // The append takes the journal lock itself, so only its result shows whether another writer got in first.
  if (appended.value.prevHash !== claims.evidenceLedgerHash) {
    return refused('the journal changed before the verdict was recorded');
  }
  return { ok: true, value: { seq: appended.value.seq, eventHash: appended.value.hash } };
}

function signVerdict(
  claims: CompletionVerdictClaims,
  journalRef: CompletionVerdictJournalRef,
  privateKey: KeyObject,
): CompletionVerdict {
  const unsigned = { schemaVersion: COMPLETION_VERDICT_SCHEMA_VERSION, claims, journalRef };
  const signature = signLock(completionVerdictSigningPayload(unsigned), privateKey);
  return { ...unsigned, signature: signature.toString('base64') };
}

async function storeVerdict(target: string, verdict: CompletionVerdict): Promise<void> {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(verdict, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, target);
}
