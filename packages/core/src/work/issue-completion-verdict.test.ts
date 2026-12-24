// packages/core/src/work/issue-completion-verdict.test.ts
//
// TK-02 on a real Git repository, judged only by what a gate observes. The user's own key is never read.
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { existsSync, promises as fs, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canonicalizeJson,
  COMPLETION_VERDICT_TRUST_FILE,
  ensureKeyPair,
  readTrustedVerdictKeys,
  signLock,
  verdictKeyId,
  verifyCompletionVerdict,
  type CompletionVerdict,
  type JournalEvent,
  type JournalEventKind,
} from '@agentic-sdlc-kit/contracts';
import { rotateVerdictKey, verdictKeyPath } from '../config/verdict-key.js';
import { readCriteriaLock } from '../planning/criteria-lock/io.js';
import { recordNextOffer } from '../workflows/decision-trace.js';
import { finalizeFeatureRun } from '../workflows/feature-workflow.js';
import { appendJournalEvent, readJournal, verifyJournal } from '../workflows/journal.js';
import { journalPath } from '../workflows/journal/paths.js';
import { computeNextAction } from '../workflows/next-action.js';
import { codeStateFingerprint } from './completion-verdict.js';
import {
  completionVerdictPath,
  issueCompletionVerdict,
  recordPreVerificationState,
} from './issue-completion-verdict.js';
import {
  createRunReadyToVerify,
  RUN_ID,
  setSwitch,
  SOURCE,
  TASK_ID,
  valueOf,
  writeProjectFile,
  type RunFixture,
} from '../../test-fixtures/governed-run.js';

let temp: string;
let projectRoot: string;
let run: RunFixture['run'];

beforeEach(async () => {
  ({ temp, run } = await createRunReadyToVerify());
  projectRoot = run.projectRoot;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(temp, { recursive: true, force: true });
});

const verify = async () => valueOf(await finalizeFeatureRun(run));
const journalText = (): string => readFileSync(journalPath(projectRoot, RUN_ID), 'utf8');
const journalKinds = async () => valueOf(await readJournal(projectRoot, RUN_ID)).map((e) => e.kind);
const verdictFile = (): string => completionVerdictPath(projectRoot, RUN_ID);
const storedVerdict = (): CompletionVerdict => JSON.parse(readFileSync(verdictFile(), 'utf8'));

async function append(kind: JournalEventKind): Promise<JournalEvent> {
  const actor = { kind: 'kit' } as const;
  const event = { featureId: RUN_ID, taskId: TASK_ID, kind, actor, payload: {} };
  return valueOf(await appendJournalEvent(projectRoot, event));
}

/** What a gate decides, comparing the verdict only with what it observes itself. */
async function gate(verdict: unknown = storedVerdict()) {
  const events = valueOf(await readJournal(projectRoot, RUN_ID));
  const finalized = events.filter((e) => e.kind === 'workflow.finalized').at(-1);
  const lock = valueOf(await readCriteriaLock(projectRoot, RUN_ID));
  const { anchorHash = '' } = valueOf(await verifyJournal(projectRoot, RUN_ID));
  return verifyCompletionVerdict({
    verdict,
    expected: {
      runId: RUN_ID,
      taskId: RUN_ID,
      workflow: 'feature',
      acceptanceCriteriaHash: lock?.lockHash ?? '',
      evidenceLedgerHash: finalized?.hash ?? '',
      codeStateHash: valueOf(await codeStateFingerprint(projectRoot)),
    },
    journal: { status: 'available', events, anchorHash },
    trustedKeys: readTrustedVerdictKeys(run.userConfigDir),
  });
}

/** The stored verdict naming `keyId`, signed the way `kit lock sign` signs any JSON it is given. */
function resign(key: KeyObject, keyId: string): CompletionVerdict {
  const { signature: _signature, ...stored } = storedVerdict();
  const unsigned = { ...stored, claims: { ...stored.claims, keyId } };
  return { ...unsigned, signature: signLock(canonicalizeJson(unsigned), key).toString('base64') };
}

function otherVerdictKey(): KeyObject {
  const otherDir = path.join(temp, 'other-config');
  rotateVerdictKey(otherDir);
  return createPrivateKey(readFileSync(verdictKeyPath(otherDir), 'utf8'));
}

function lockSigningKey(): KeyObject {
  vi.stubEnv('AGENTIC_SDLC_KIT_HOME', run.userConfigDir);
  return createPrivateKey(readFileSync(ensureKeyPair().privateKeyPath, 'utf8'));
}

describe('kit verify with a trusted signing key', () => {
  beforeEach(() => void rotateVerdictKey(run.userConfigDir));

  it('should issue a verdict the gate accepts, also after run.completed is offered', async () => {
    const completionVerdict = { status: 'issued' };
    expect(await verify()).toMatchObject({ status: 'passed', completionVerdict });
    expect((await journalKinds()).slice(-2)).toEqual(['workflow.finalized', 'completion.verdict']);
    expect(await gate()).toMatchObject({ ok: true, claims: { runId: RUN_ID, taskId: RUN_ID } });
    await recordNextOffer(projectRoot, valueOf(await computeNextAction(run)));
    expect((await journalKinds()).at(-1)).toBe('next.offered');
    expect((await gate()).ok).toBe(true);
    expect(await fs.readdir(path.dirname(verdictFile()))).toEqual([`${RUN_ID}.json`]);
  });

  it('should issue nothing on a dry run', async () => {
    const report = valueOf(await finalizeFeatureRun({ ...run, dryRun: true }));
    expect(report.completionVerdict).toBeUndefined();
    expect((await journalKinds()).at(-1)).toBe('workflow.finalized');
    expect(existsSync(verdictFile())).toBe(false);
  });

  it('should sign fail when verification fails, and an edit to pass breaks the signature', async () => {
    setSwitch(temp, 'fail');
    const completionVerdict = { status: 'issued' };
    expect(await verify()).toMatchObject({ status: 'failed', completionVerdict });
    expect(await gate()).toMatchObject({ reason: 'kit_rejected_completion' });
    const verdict = storedVerdict();
    const edited = { ...verdict, claims: { ...verdict.claims, outcome: 'pass' } };
    expect(await gate(edited)).toMatchObject({ reason: 'bad_signature' });
  });

  it.each([
    ['another verdict key', otherVerdictKey],
    ['the key and signer behind kit lock sign', lockSigningKey],
  ])('should refuse a verdict signed with %s', async (_name, loadKey) => {
    await verify();
    const key = loadKey();
    const forged = resign(key, verdictKeyId(createPublicKey(key)));
    expect(await gate(forged)).toMatchObject({ reason: 'untrusted_key' });
    const reusingTrustedId = resign(key, storedVerdict().claims.keyId);
    expect(await gate(reusingTrustedId)).toMatchObject({ reason: 'bad_signature' });
  });

  it('should be superseded when an old verdict file is restored after new work', async () => {
    await verify();
    const restored = storedVerdict();
    await append('phase.recorded');
    expect(await gate(restored)).toMatchObject({ reason: 'verdict_superseded' });
  });

  it('should refuse the first verdict after a second verify, and accept the second', async () => {
    await verify();
    const first = storedVerdict();
    await verify();
    expect(await gate(first)).toMatchObject({ reason: 'evidence_ledger_mismatch' });
    expect((await gate()).ok).toBe(true);
  });

  it('should go stale when the code is edited, but not when Kit writes a run snapshot', async () => {
    await verify();
    const snapshot = `.ai-kit/runs/${RUN_ID}/code-intelligence/impact-analysis.json`;
    await writeProjectFile(projectRoot, snapshot, '{}');
    expect((await gate()).ok).toBe(true);
    await fs.appendFile(path.join(projectRoot, SOURCE), '// later edit\n');
    expect(await gate()).toMatchObject({ reason: 'stale_code_state' });
  });

  it('should be refused when the journal tail was cut off', async () => {
    await verify();
    const cut = journalText().trimEnd().split('\n').slice(0, -1).join('\n');
    writeFileSync(journalPath(projectRoot, RUN_ID), `${cut}\n`);
    expect(await gate()).toMatchObject({ reason: 'journal_truncated' });
  });
});

describe('when Kit must not sign', () => {
  /** Issues nothing, and leaves the journal one ordinary workflow.finalized event longer. */
  async function expectUnsignedVerify(completionVerdict: object): Promise<void> {
    const before = journalText();
    expect(await verify()).toMatchObject({ status: 'passed', completionVerdict });
    expect(journalText().startsWith(before)).toBe(true);
    // Parsing fails when more than one event was added.
    expect(JSON.parse(journalText().slice(before.length))).toMatchObject({
      kind: 'workflow.finalized',
      actor: { kind: 'human' },
      payload: { status: 'passed', reportStatus: 'passed', checkCount: 1, dryRun: false },
    });
    expect(existsSync(verdictFile())).toBe(false);
  }

  it('should leave the result and journal as before when there is no key', async () => {
    const reason = expect.stringContaining('kit verdict-key rotate');
    await expectUnsignedVerify({ status: 'not_configured', reason });
    expect(existsSync(run.userConfigDir)).toBe(false);
  });

  it('should say why when the key is not trusted', async () => {
    rotateVerdictKey(run.userConfigDir);
    rmSync(path.join(run.userConfigDir, 'keys', COMPLETION_VERDICT_TRUST_FILE));
    const reason = expect.stringContaining('not trusted');
    await expectUnsignedVerify({ status: 'not_issued', reason });
  });

  it('should not sign when a file changed while verification ran', async () => {
    rotateVerdictKey(run.userConfigDir);
    setSwitch(temp, 'edit');
    const reason = expect.stringContaining('files changed while verification ran');
    await expectUnsignedVerify({ status: 'not_issued', reason });
  });

  it('should keep the verify result when the verdict file cannot be written', async () => {
    rotateVerdictKey(run.userConfigDir);
    writeFileSync(path.dirname(verdictFile()), 'a file where the directory belongs');
    const completionVerdict = { status: 'not_issued' };
    expect(await verify()).toMatchObject({ status: 'passed', completionVerdict });
  });

  it.each([
    [['phase.recorded', 'workflow.finalized'], 'passed', 'journal'],
    [['workflow.finalized', 'phase.recorded'], 'passed', 'journal'],
    [['workflow.finalized'], 'blocked', 'blocked'],
  ] as const)('should not sign after %j when verification is %s', async (kinds, status, why) => {
    rotateVerdictKey(run.userConfigDir);
    const before = await recordPreVerificationState(run);
    const events: JournalEvent[] = [];
    for (const kind of kinds) events.push(await append(kind));
    const value = events.find((e) => e.kind === 'workflow.finalized')!;
    const final = { before, finalized: { ok: true, value }, verification: { status } } as const;
    const report = await issueCompletionVerdict(run, final);
    expect(report).toEqual({ status: 'not_issued', reason: expect.stringContaining(why) });
    expect(existsSync(verdictFile())).toBe(false);
  });
});
