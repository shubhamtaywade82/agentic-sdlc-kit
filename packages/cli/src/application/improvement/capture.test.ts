import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { afterDispatch, captureKitFailure } from './capture.js';
import type { GitRunner } from './scrub-terms.js';

// A fictional developer's repository, as git would report it.
const git: GitRunner = async (_cwd, args) => {
  const key = args.join(' ');
  if (key === 'remote get-url origin') return 'git@github.com:acme-corp/acme-payments.git';
  if (key === 'rev-parse --abbrev-ref HEAD') return 'feature/billing-v2';
  if (key === 'config user.name') return 'Priya Sharma';
  if (key === 'config user.email') return 'priya@acme.dev';
  return undefined;
};
const DEPS = { git, env: {}, kitVersion: '0.10.2' };

let dir: string;

async function optIn(): Promise<void> {
  await mkdir(path.join(dir, '.ai-kit'), { recursive: true });
  await writeFile(path.join(dir, '.ai-kit', 'improvement.yml'), 'version: 1\nkitFeedback:\n  capture: true\n');
}

const failure = (message: string) => ({ cwd: dir, command: 'verify', exitCode: 2, failure: 'runtime-error' as const, message });

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'kit-capture-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('captureKitFailure', () => {
  it('records nothing and creates no state when the user has not opted in', async () => {
    expect(await captureKitFailure(failure('ENOENT: missing'), DEPS)).toBeUndefined();
    expect(await readdir(dir)).toEqual([]);
  });

  it('records a sanitized record with no trace of the project, repository, branch or author', async () => {
    await optIn();
    const message = `ENOENT: no such file, open '${dir}/src/ledger.ts' on feature/billing-v2 by Priya Sharma <priya@acme.dev> for acme-corp/acme-payments`;
    const record = await captureKitFailure(failure(message), DEPS);
    expect(record?.errorCode).toBe('ENOENT');
    const json = JSON.stringify(record).toLowerCase();
    for (const term of [dir.toLowerCase(), path.basename(dir).toLowerCase(), 'acme', 'priya', 'sharma', 'billing', 'ledger']) {
      expect(json).not.toContain(term);
    }
  });

  it('scrubs what the user typed: refs, globs and flag values never reach the record', async () => {
    await optIn();
    const argv = ['improve', 'scan', '--changed-only', 'hotfix-ledger', '--ignore=vendor/acmekit/**'];
    const message = 'git diff hotfix-ledger...HEAD failed; ignore acmekit; exit 128';
    const record = await captureKitFailure({ ...failure(message), argv }, DEPS);
    const json = JSON.stringify(record).toLowerCase();
    for (const term of ['hotfix-ledger', 'ledger', 'acmekit']) expect(json).not.toContain(term);
  });

  it('never throws on an invalid config, and records nothing', async () => {
    await mkdir(path.join(dir, '.ai-kit'), { recursive: true });
    await writeFile(path.join(dir, '.ai-kit', 'improvement.yml'), 'version: 2\n');
    await expect(captureKitFailure(failure('boom'), DEPS)).resolves.toBeUndefined();
  });
});

describe('afterDispatch', () => {
  it('captures runtime failures of known commands only', async () => {
    await optIn();
    const known = (n: string): boolean => n === 'verify';
    await afterDispatch(dir, ['verify'], { exitCode: 1, command: 'verify', message: 'usage' }, known, DEPS);
    await afterDispatch(dir, ['x'], { exitCode: 2, command: 'not-a-command', message: 'x' }, known, DEPS);
    expect(await readdir(dir)).toEqual(['.ai-kit']);
    await afterDispatch(dir, ['verify'], { exitCode: 2, command: 'verify', message: 'ENOENT: missing' }, known, DEPS);
    const stored = await readdir(path.join(dir, '.ai-kit', 'state', 'kit-feedback'));
    expect(stored.filter((n) => n.endsWith('.json'))).toHaveLength(1);
  });
});
