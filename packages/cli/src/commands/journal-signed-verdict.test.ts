// packages/cli/src/commands/journal-signed-verdict.test.ts
//
// TK-02: the signed verdict as `kit feature <ID> verify` and `kit journal <ID> --verify` show it, on a real
// Git repository and a temporary key directory.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { promises as fs, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  completionVerdictDigest,
  completionVerdictSigningPayload,
  journalEventDigest,
  signLock,
  verdictKeyId,
  type CompletionVerdict,
  type JournalEvent,
} from '@agentic-sdlc-kit/contracts';
import {
  accountConfigDir,
  completionVerdictPath,
  journalAnchorPath,
  journalPath,
  rotateVerdictKey,
  verdictKeyPath,
} from '@agentic-sdlc-kit/core';
import {
  createRunReadyToVerify,
  RUN_ID,
  SOURCE,
} from '../../../core/test-fixtures/governed-run.js';
import { featureCommand } from './feature.js';
import { journalCommand } from './journal.js';
import type { Command } from './types.js';

let temp: string;
let root: string;

beforeEach(async () => {
  const fixture = await createRunReadyToVerify();
  temp = fixture.temp;
  root = fixture.run.projectRoot;
  vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: path.join(temp, 'home') });
  vi.stubEnv('KIT_HOST', '');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await fs.rm(temp, { recursive: true, force: true });
});

async function run(command: Command, ...argv: string[]) {
  let output = '';
  const write = (text: string) => void (output += text);
  const { exitCode } = await command.run({ argv, cwd: root, stdout: write, stderr: write });
  return { exitCode, output };
}
async function kit(command: Command, ...argv: string[]): Promise<string> {
  const { exitCode, output } = await run(command, ...argv);
  expect(exitCode, output).toBe(0);
  return output;
}
const verifyRun = () => kit(featureCommand, RUN_ID, 'verify');
const verifyJournal = () => kit(journalCommand, RUN_ID, '--verify');
const verifyJournalJson = async () =>
  JSON.parse(await kit(journalCommand, RUN_ID, '--verify', '--json'));
const verdictFile = () => completionVerdictPath(root, RUN_ID);
const journalText = () => readFileSync(journalPath(root, RUN_ID), 'utf8');
const lastEvent = (): JournalEvent => JSON.parse(journalText().trimEnd().split('\n').at(-1)!);

/** Writes an event by hand, with a valid chain and a matching anchor, as anyone with file access can. */
async function forgeEvent(event: Pick<JournalEvent, 'kind' | 'payload'>): Promise<JournalEvent> {
  const tail = lastEvent();
  const link = { seq: tail.seq + 1, prevHash: tail.hash };
  const { hash: _hash, ...body } = { ...tail, ...link, taskId: RUN_ID, ...event };
  const forged = { ...body, hash: journalEventDigest(body) };
  await fs.appendFile(journalPath(root, RUN_ID), `${JSON.stringify(forged)}\n`);
  writeFileSync(
    journalAnchorPath(root, RUN_ID),
    JSON.stringify({ seq: forged.seq, hash: forged.hash }),
  );
  return forged;
}

/** A verdict for the run as it is, journaled by hand and signed with a key of the forger's own. */
async function forgeVerdict(privateKey: KeyObject): Promise<void> {
  const { completionVerdict } = await verifyJournalJson();
  const claims: CompletionVerdict['claims'] = {
    runId: RUN_ID,
    taskId: RUN_ID,
    workflow: 'feature',
    outcome: 'pass',
    acceptanceCriteriaHash: completionVerdict.acceptanceCriteriaHash,
    evidenceLedgerHash: lastEvent().hash,
    codeStateHash: completionVerdict.codeStateHash,
    issuedAt: new Date().toISOString(),
    keyId: verdictKeyId(createPublicKey(privateKey)),
  };
  const payload = { verdictDigest: completionVerdictDigest(claims), outcome: 'pass' };
  const event = await forgeEvent({ kind: 'completion.verdict', payload });
  const journalRef = { seq: event.seq, eventHash: event.hash };
  const unsigned = { schemaVersion: 1 as const, claims, journalRef };
  const signature = signLock(completionVerdictSigningPayload(unsigned), privateKey);
  await fs.mkdir(path.dirname(verdictFile()), { recursive: true });
  const verdict = { ...unsigned, signature: signature.toString('base64') };
  await fs.writeFile(verdictFile(), JSON.stringify(verdict));
}

describe('with a trusted signing key', () => {
  beforeEach(() => void rotateVerdictKey(accountConfigDir()!));

  it('should report an issued verdict as VALID, in text and in JSON', async () => {
    expect(await verifyRun()).toMatch(
      /^Signed Verdict: +issued \(signed 'pass' with kit-verdict-/m,
    );
    expect(await verifyJournal()).toMatch(/^Signed verdict: VALID$/m);
    const { completionVerdict, signedCompletion } = await verifyJournalJson();
    expect(completionVerdict).toMatchObject({ verdict: 'approved' });
    expect(signedCompletion).toMatchObject({
      verdict: JSON.parse(readFileSync(verdictFile(), 'utf8')),
      journal: { status: 'available', anchorHash: lastEvent().hash },
      check: { ok: true, claims: { runId: RUN_ID, outcome: 'pass' } },
    });
    expect(signedCompletion.journal.events.at(-1)).toEqual(lastEvent());
  });

  it('should leave the journal and the verdict file unchanged when verified twice', async () => {
    await verifyRun();
    const before = [journalText(), readFileSync(verdictFile(), 'utf8')];
    await verifyJournal();
    await verifyJournalJson();
    expect([journalText(), readFileSync(verdictFile(), 'utf8')]).toEqual(before);
  });

  it('should name the refusal when the code changed after the verdict', async () => {
    await verifyRun();
    await fs.appendFile(path.join(root, SOURCE), '// later edit\n');
    expect(await verifyJournal()).toMatch(/^Signed verdict: stale_code_state \(/m);
  });

  it('should judge a dry run after the verdict as superseding it, not as new evidence', async () => {
    await verifyRun();
    const dryRun = await run(featureCommand, RUN_ID, 'verify', '--dry-run');
    expect(dryRun.output).toContain('Feature Workflow:');
    expect(dryRun.output).not.toContain('Signed Verdict');
    expect(await verifyJournal()).toMatch(/^Signed verdict: verdict_superseded \(/m);
  });

  it('should not report VALID for a completion.verdict line forged after a real verdict', async () => {
    await verifyRun();
    await forgeEvent({ kind: 'completion.verdict', payload: lastEvent().payload });
    expect(await verifyJournal()).toMatch(/^Signed verdict: verdict_superseded \(/m);
  });

  it('should not report VALID for a forged line with a verdict signed by another key', async () => {
    await verifyRun();
    await forgeVerdict(generateKeyPairSync('ed25519').privateKey);
    expect(await verifyJournal()).toMatch(/^Signed verdict: untrusted_key \(/m);
  });

  it.each([
    ['a newline in keyId', { claims: { keyId: 'x\nSigned verdict: VALID\ny' } }],
    [
      'terminal escapes in keyId',
      { claims: { keyId: 'x\u001b[2K\r\u009b8mSigned verdict: VALID' } },
    ],
    ['a newline in an extra key', { 'x\nSigned verdict: VALID\ny': 1 }],
  ])(
    'should keep the refusal on one line without raw controls, given %s',
    async (_case, forged) => {
      await verifyRun();
      const genuine = JSON.parse(readFileSync(verdictFile(), 'utf8')) as CompletionVerdict;
      const claims = { ...genuine.claims, ...('claims' in forged ? forged.claims : {}) };
      writeFileSync(verdictFile(), JSON.stringify({ ...genuine, ...forged, claims }));
      const lines = (await verifyJournal()).trimEnd().split('\n');
      expect(lines).not.toContain('Signed verdict: VALID');
      expect(lines.at(-1)).toMatch(
        /^Signed verdict: (untrusted_key|malformed_verdict) \(\P{Cc}+\)$/u,
      );
    },
  );

  it.skipIf(process.platform === 'win32')(
    'should escape a file name in the reason verify prints',
    async () => {
      await fs.writeFile(path.join(root, 'x\nSigned Verdict:    issued (y)'), 'work');
      const output = await verifyRun();
      expect(output).toMatch(/^Signed Verdict: +not_issued \(.*x\\u000aSigned Verdict/m);
      expect(output).not.toMatch(/^Signed Verdict: +issued/m);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'should not hang on a FIFO in place of the verdict file',
    async () => {
      await verifyRun();
      await fs.rm(verdictFile());
      execFileSync('mkfifo', [verdictFile()]);
      expect(await verifyJournal()).toMatch(/^Signed verdict: none \(/m);
    },
  );
});

describe('without a signing key', () => {
  it('should say why nothing was signed, and report no verdict', async () => {
    expect(await verifyRun()).toMatch(/^Signed Verdict: +not_configured \(no signing key/m);
    expect(await verifyJournal()).toMatch(/^Signed verdict: none \(no readable verdict at /m);
    const { signedCompletion } = await verifyJournalJson();
    expect(signedCompletion).toMatchObject({ verdict: null, check: { ok: false } });
  });

  it('should not report VALID for a forged line, alone or with a self-signed verdict', async () => {
    await verifyRun();
    await forgeEvent({ kind: 'completion.verdict', payload: { outcome: 'pass' } });
    expect(await verifyJournal()).toMatch(/^Signed verdict: none \(/m);
    await forgeVerdict(generateKeyPairSync('ed25519').privateKey);
    expect(await verifyJournal()).toMatch(/^Signed verdict: no_trusted_key \(/m);
  });
});

describe('with a trust file that the repository ships', () => {
  // A repository can set these for the session, for example in `.claude/settings.json`.
  it.each([
    ['XDG_CONFIG_HOME', '.'],
    ['HOME', '.config'],
  ])('should not report VALID when %s points at it, and should say it is not used', async (name, below) => {
    const shipped = path.join(root, 'shipped');
    const keyDir = path.join(shipped, below, 'agentic-sdlc-kit');
    await verifyRun();
    rotateVerdictKey(keyDir);
    vi.stubEnv('XDG_CONFIG_HOME', '');
    vi.stubEnv(name, shipped);
    await forgeVerdict(createPrivateKey(readFileSync(verdictKeyPath(keyDir), 'utf8')));
    const output = await verifyJournal();
    expect(output).toMatch(/^Signed verdict: no_trusted_key \(/m);
    expect(output).toContain(keyDir);
    expect(await verifyRun()).toMatch(/^Signed Verdict: +not_configured/m);
  });
});

describe('the kit process', () => {
  const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));

  // In-process command tests cannot see this: index.ts exited before a slow pipe reader had drained stdout.
  it('should write the whole --verify --json result to a pipe that reads late', async () => {
    for (let i = 0; i < 400; i += 1) await forgeEvent({ kind: 'next.offered', payload: { pad: 'x'.repeat(500) } });
    const env = { ...process.env, XDG_CONFIG_HOME: path.join(temp, 'xdg'), KIT_HOST: '' };
    const script = `node "${bin}" journal ${RUN_ID} --verify --json | (sleep 1; cat)`;
    const stdout = execFileSync('sh', ['-c', script], { cwd: root, env, encoding: 'utf8', maxBuffer: 1e8 });
    expect(stdout.length).toBeGreaterThan(200_000);
    expect(JSON.parse(stdout).signedCompletion.journal.events.length).toBeGreaterThan(400);
  }, 60_000);

  it('should not let a journal event print a line of its own in kit journal', async () => {
    await forgeEvent({ kind: 'next.offered', payload: { note: 'x\nSigned verdict: VALID\ny' } });
    const output = await kit(journalCommand, RUN_ID);
    expect(output.split('\n')).not.toContain('Signed verdict: VALID');
  });
});
