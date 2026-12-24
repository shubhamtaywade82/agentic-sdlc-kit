// packages/core/src/work/issue-completion-verdict-window.test.ts
//
// TK-02: a verdict may only cover what the gates judged, so nothing may move between the gates and the
// signature. Without a usable key, verify must do no extra work at all.
import { execFileSync } from 'node:child_process';
import { promises as fs, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPLETION_VERDICT_TRUST_FILE, type JournalEvent } from '@agentic-sdlc-kit/contracts';
import type * as gateModule from '../acceptance-contracts/gate.js';
import { enforceFeatureContracts } from '../acceptance-contracts/gate.js';
import { rotateVerdictKey } from '../config/verdict-key.js';
import { finalizeFeatureRun } from '../workflows/feature-workflow.js';
import { appendJournalEvent, readJournal } from '../workflows/journal.js';
import { journalPath } from '../workflows/journal/paths.js';
import type * as verdictModule from './completion-verdict.js';
import { codeStateFingerprint } from './completion-verdict.js';
import { issueCompletionVerdict, recordPreVerificationState } from './issue-completion-verdict.js';
import {
  createRunReadyToVerify,
  RUN_ID,
  SOURCE,
  valueOf,
  type RunFixture,
} from '../../test-fixtures/governed-run.js';

vi.mock('../acceptance-contracts/gate.js', async (importOriginal) => {
  const real = await importOriginal<typeof gateModule>();
  return { ...real, enforceFeatureContracts: vi.fn(real.enforceFeatureContracts) };
});
vi.mock('./completion-verdict.js', async (importOriginal) => {
  const real = await importOriginal<typeof verdictModule>();
  return { ...real, codeStateFingerprint: vi.fn(real.codeStateFingerprint) };
});

let fixture: RunFixture;
let run: RunFixture['run'];

beforeEach(async () => {
  fixture = await createRunReadyToVerify();
  run = fixture.run;
  vi.clearAllMocks();
});

afterEach(async () => {
  await fs.rm(fixture.temp, { recursive: true, force: true });
});

const verify = async () => valueOf(await finalizeFeatureRun(run));
const inProject = (relPath: string): string => path.join(run.projectRoot, relPath);

/** A link that would block for ever if anything followed it: no process writes to the FIFO. */
async function linkToFifo(): Promise<void> {
  execFileSync('mkfifo', [path.join(fixture.temp, 'fifo')]);
  await fs.symlink('../fifo', inProject('pipe'));
}

describe('kit verify without a usable signing key', () => {
  it('should not fingerprint the tree when there is no key', async () => {
    expect(await verify()).toMatchObject({ completionVerdict: { status: 'not_configured' } });
    expect(codeStateFingerprint).not.toHaveBeenCalled();
  });

  it('should not fingerprint the tree when the key is not trusted', async () => {
    rotateVerdictKey(run.userConfigDir);
    rmSync(path.join(run.userConfigDir, 'keys', COMPLETION_VERDICT_TRUST_FILE));
    expect(await verify()).toMatchObject({ completionVerdict: { status: 'not_issued' } });
    expect(codeStateFingerprint).not.toHaveBeenCalled();
  });

  it('should not sign with a key that appeared while verification ran', async () => {
    const before = await recordPreVerificationState(run);
    rotateVerdictKey(run.userConfigDir);
    const report = await issueAfterFinalized(before);
    expect(report).toMatchObject({
      status: 'not_issued',
      reason: expect.stringContaining('no usable signing key'),
    });
  });
});

describe.skipIf(process.platform === 'win32')('kit verify with a link to a FIFO', () => {
  it.each([
    ['without a key', false, 'not_configured'],
    ['with a key', true, 'issued'],
  ] as const)('should finish %s', async (_name, hasKey, status) => {
    if (hasKey) rotateVerdictKey(run.userConfigDir);
    await linkToFifo();
    expect(await verify()).toMatchObject({ status: 'passed', completionVerdict: { status } });
  });
});

async function issueAfterFinalized(
  before: Awaited<ReturnType<typeof recordPreVerificationState>>,
  tamper: () => void = () => undefined,
) {
  const event = {
    featureId: RUN_ID,
    kind: 'workflow.finalized',
    actor: { kind: 'human' },
  } as const;
  const finalized = await appendJournalEvent(run.projectRoot, { ...event, payload: {} });
  tamper();
  return issueCompletionVerdict(run, { before, finalized, verification: { status: 'passed' } });
}

describe('when something moves between the gates and the signature', () => {
  beforeEach(() => void rotateVerdictKey(run.userConfigDir));

  it('should not sign when a planned file is edited after the gates and before verification', async () => {
    vi.mocked(enforceFeatureContracts).mockImplementationOnce(async () => {
      await fs.appendFile(inProject(SOURCE), '// never judged by the gates\n');
      return { ok: true, value: true };
    });
    const reason = expect.stringContaining('files changed');
    expect(await verify()).toMatchObject({ completionVerdict: { status: 'not_issued', reason } });
  });

  const lines = (): string[] =>
    readFileSync(journalPath(run.projectRoot, RUN_ID), 'utf8').trimEnd().split('\n');
  const writeLines = (kept: string[]): void =>
    writeFileSync(journalPath(run.projectRoot, RUN_ID), `${kept.join('\n')}\n`);

  it.each([
    [
      'rewritten',
      (): void => writeLines([lines()[0]!.replace('"seq":0', '"seq":7'), ...lines().slice(1)]),
    ],
    ['reordered', (): void => writeLines([lines()[1]!, lines()[0]!, ...lines().slice(2)])],
    ['given a malformed line', (): void => writeLines([...lines(), 'not json'])],
    ['cut short', (): void => writeLines(lines().slice(0, -1))],
  ])('should not sign or record a verdict when the journal was %s', async (_name, tamper) => {
    const report = await issueAfterFinalized(await recordPreVerificationState(run), tamper);
    expect(report).toMatchObject({
      status: 'not_issued',
      reason: expect.stringContaining('the journal changed'),
    });
    expect(lines().join('\n')).not.toContain('"completion.verdict"');
  });

  it('should say the journal changed, not grew, when it was cut before workflow.finalized', async () => {
    const before = await recordPreVerificationState(run);
    writeLines(lines().slice(0, -1));
    const reason = 'the journal changed while verification ran';
    expect(await issueAfterFinalized(before)).toMatchObject({
      status: 'not_issued',
      reason: expect.stringContaining(reason),
    });
    const kinds = valueOf(await readJournal(run.projectRoot, RUN_ID)).map(
      (e: JournalEvent) => e.kind,
    );
    expect(kinds).not.toContain('completion.verdict');
  });
});
