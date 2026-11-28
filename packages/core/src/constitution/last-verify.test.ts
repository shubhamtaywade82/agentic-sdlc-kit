import { mkdtemp, rm } from 'node:fs/promises';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { VerificationReport } from '@agentic-sdlc-kit/contracts';
import { lastVerifyPath, readLastVerify, recordLastVerify } from './last-verify.js';

const REPORT: VerificationReport = {
  schemaVersion: 1,
  runId: 'run-1',
  status: 'passed',
  checks: [{ id: 'test', status: 'passed' }],
};

let root: string;
const env = (): NodeJS.ProcessEnv => ({});
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-last-verify-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('last verify record', () => {
  it('stores under the gitignored state directory', () => {
    expect(lastVerifyPath(root, env())).toBe(path.join(root, '.ai-kit', 'state', 'last-verify.json'));
  });

  it('is null when nothing has been recorded', async () => {
    expect(await readLastVerify(root, env())).toEqual({ ok: true, value: null });
  });

  it('round-trips a valid report', async () => {
    expect((await recordLastVerify(root, REPORT, env())).ok).toBe(true);
    expect(await readLastVerify(root, env())).toEqual({ ok: true, value: REPORT });
  });

  it('fails closed on a corrupt record instead of reporting nothing', async () => {
    await recordLastVerify(root, REPORT, env());
    await fs.writeFile(lastVerifyPath(root, env()), '{"schemaVersion": 9}');
    expect((await readLastVerify(root, env())).ok).toBe(false);
  });
});
