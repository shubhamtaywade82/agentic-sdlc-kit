import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KitFeedbackSchema } from '@agentic-sdlc-kit/contracts';
import {
  buildKitFeedback,
  kitFeedbackDir,
  listKitFeedback,
  readKitFeedback,
  recordKitFeedback,
  type KitFailureInput,
} from './kit-feedback.js';

const ENV = {};
const base: KitFailureInput = {
  kitVersion: '0.10.2',
  command: 'verify',
  failure: 'runtime-error',
  exitCode: 2,
  platform: 'linux',
  nodeVersion: '22.11.0',
};

const priya = { terms: ['/home/priya/acme-payments', 'acme-payments', '/home/priya', 'priya'] };
const ravi = { terms: ['/Users/ravi/globex-ledger', 'globex-ledger', '/Users/ravi', 'ravi'] };

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'kit-feedback-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('buildKitFeedback', () => {
  it('returns a schema-valid record with no trace of the user or project', () => {
    const f = buildKitFeedback(
      { ...base, message: "ENOENT: no such file, open '/home/priya/acme-payments/vitest.config.ts'" },
      priya,
    );
    expect(f).toBeDefined();
    expect(KitFeedbackSchema.safeParse(f).success).toBe(true);
    expect(f?.errorCode).toBe('ENOENT');
    const json = JSON.stringify(f).toLowerCase();
    for (const term of ['priya', 'acme', 'vitest.config']) expect(json).not.toContain(term);
  });

  it('gives two users with the same failure the same key, so a key cannot identify either', () => {
    const a = buildKitFeedback({ ...base, message: "ENOENT: open '/home/priya/acme-payments/x.ts'" }, priya);
    const b = buildKitFeedback({ ...base, message: "ENOENT: open '/Users/ravi/globex-ledger/y.ts'" }, ravi);
    expect(a?.key).toBeDefined();
    expect(a?.key).toBe(b?.key);
  });

  it('gives different failures different keys', () => {
    const a = buildKitFeedback({ ...base, message: 'ENOENT: missing' }, priya);
    const b = buildKitFeedback({ ...base, command: 'feature', message: 'ENOENT: missing' }, priya);
    expect(a?.key).not.toBe(b?.key);
  });

  it('maps unknown platforms to other and records the Node major only', () => {
    const f = buildKitFeedback({ ...base, platform: 'freebsd' }, priya);
    expect(f?.os).toBe('other');
    expect(f?.nodeMajor).toBe(22);
  });

  it('fails closed when the input cannot form a valid record', () => {
    expect(buildKitFeedback({ ...base, kitVersion: 'dev-build' }, priya)).toBeUndefined();
    expect(buildKitFeedback({ ...base, command: 'Not A Command' }, priya)).toBeUndefined();
  });
});

describe('local feedback store', () => {
  it('stores a record and counts repeats of the same key', async () => {
    const f = buildKitFeedback({ ...base, message: 'ENOENT: missing' }, priya);
    if (!f) throw new Error('expected a record');
    await recordKitFeedback(dir, f, ENV);
    const again = await recordKitFeedback(dir, f, ENV);
    expect(again.occurrences).toBe(2);
    const listed = await listKitFeedback(dir, ENV);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.occurrences).toBe(2);
  });

  it('keeps stored records out of git even when the repository does not ignore kit state', async () => {
    execFileSync('git', ['init', '-q', dir]);
    const f = buildKitFeedback({ ...base, message: 'ENOENT: missing' }, priya);
    if (!f) throw new Error('expected a record');
    await recordKitFeedback(dir, f, ENV);
    const status = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' });
    expect(status).toBe('');
  });

  it('refuses keys that are not 16 hex characters, so a key cannot traverse paths', async () => {
    expect(await readKitFeedback(dir, '../../etc/passwd', ENV)).toBeUndefined();
    expect(await readKitFeedback(dir, 'ABCDEF0123456789', ENV)).toBeUndefined();
  });

  it('skips malformed files instead of listing or submitting them', async () => {
    const feedbackDir = kitFeedbackDir(dir, ENV);
    await mkdir(feedbackDir, { recursive: true });
    await writeFile(path.join(feedbackDir, '0123456789abcdef.json'), '{"schemaVersion":1,"extra":"x"}');
    await writeFile(path.join(feedbackDir, 'fedcba9876543210.json'), 'not json');
    expect(await listKitFeedback(dir, ENV)).toEqual([]);
  });

  it('returns an empty list when nothing has been recorded', async () => {
    expect(await listKitFeedback(dir, ENV)).toEqual([]);
  });
});
