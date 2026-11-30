import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { improvement } from '@agentic-sdlc-kit/core';
import type { KitFeedback } from '@agentic-sdlc-kit/contracts';
import type { GhRunner } from '../application/improvement/upstream.js';
import { createImproveCommand } from './improve.js';

let dir: string;
let calls: string[][];

const record: KitFeedback = {
  schemaVersion: 1,
  key: '0a1b2c3d4e5f6789',
  kitVersion: '0.10.2',
  command: 'verify',
  failure: 'runtime-error',
  exitCode: 2,
  errorCode: 'ENOENT',
  errorText: 'ENOENT: no such file, open <string>',
  os: 'linux',
  nodeMajor: 22,
  occurrences: 1,
};

function gh(responses: Array<{ code: number; stdout?: string }>): GhRunner {
  return async (args) => {
    calls.push(args);
    const r = responses.shift() ?? { code: 0 };
    return { code: r.code, stdout: r.stdout ?? '', stderr: '' };
  };
}

async function invoke(argv: string[], runner: GhRunner = gh([])) {
  let out = '';
  let err = '';
  const ctx = { argv, cwd: dir, stdout: (s: string) => (out += s), stderr: (s: string) => (err += s) };
  const r = await createImproveCommand({ gh: runner }).run(ctx);
  return { exitCode: r.exitCode, out, err };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'kit-improve-kit-'));
  calls = [];
  await improvement.recordKitFeedback(dir, record, {});
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const SUBMIT = ['issues', '--target', 'kit', '--key', record.key, '--submit'];

describe('kit improve scan --target kit', () => {
  it('lists local records as JSON', async () => {
    const r = await invoke(['scan', '--target', 'kit']);
    expect(JSON.parse(r.out)).toEqual([record]);
  });

  it('rejects an unknown target', async () => {
    expect((await invoke(['scan', '--target', 'cloud'])).exitCode).toBe(2);
  });
});

describe('kit improve issues --target kit', () => {
  it('previews every record and never calls gh', async () => {
    const r = await invoke(['issues', '--target', 'kit']);
    expect(r.exitCode).toBe(0);
    expect(r.out).toContain('nothing has been sent');
    expect(r.out).toContain('[kit-feedback] kit verify fails (ENOENT)');
    expect(calls).toEqual([]);
  });

  it('--submit without --key is refused', async () => {
    expect((await invoke(['issues', '--target', 'kit', '--submit', '--yes'])).exitCode).toBe(2);
    expect(calls).toEqual([]);
  });

  it('--submit shows what would be sent and where, and waits for --yes', async () => {
    const r = await invoke(SUBMIT);
    expect(r.out).toContain('under your GitHub account');
    expect(r.out).toContain('--yes');
    expect(calls).toEqual([]);
  });

  it('--submit --yes searches for a duplicate, then files the issue', async () => {
    const r = await invoke([...SUBMIT, '--yes'], gh([{ code: 0, stdout: '' }, { code: 0, stdout: 'https://github.com/o/r/issues/9' }]));
    expect(r.out).toContain('Filed: https://github.com/o/r/issues/9');
    expect(calls).toHaveLength(2);
    expect(calls[1]?.join(' ')).toContain(improvement.reportKeyToken(record.key));
  });

  it('links an existing report instead of filing a duplicate', async () => {
    const r = await invoke([...SUBMIT, '--yes'], gh([{ code: 0, stdout: 'https://github.com/o/r/issues/3' }]));
    expect(r.out).toContain('Already reported: https://github.com/o/r/issues/3');
    expect(calls).toHaveLength(1);
  });

  it('offers a prefilled link when gh is not installed, and sends nothing', async () => {
    const r = await invoke([...SUBMIT, '--yes'], gh([{ code: 127 }]));
    expect(r.exitCode).toBe(0);
    expect(r.out).toContain('gh is not installed');
    expect(r.out).toContain('/issues/new?title=');
    expect(calls).toHaveLength(1);
  });

  it('a record tampered on disk with PII is blocked by the egress check before gh is called', async () => {
    const feedbackDir = improvement.kitFeedbackDir(dir, {});
    const aadhaar = '23456789012' + improvement.verhoeffCheckDigit('23456789012');
    const tampered = { ...record, key: 'fedcba9876543210', errorText: `id ${aadhaar}` };
    await mkdir(feedbackDir, { recursive: true });
    await writeFile(path.join(feedbackDir, `${tampered.key}.json`), JSON.stringify(tampered));
    const r = await invoke(['issues', '--target', 'kit', '--key', tampered.key, '--submit', '--yes']);
    expect(r.exitCode).toBe(2);
    expect(r.err).toContain('blocked: outbound text matched aadhaar');
    expect(calls).toEqual([]);
  });

  it('issues needs a target, and a project scan outside a git repository fails cleanly', async () => {
    expect((await invoke(['issues'])).exitCode).toBe(2);
    const project = await invoke(['issues', '--target', 'project']);
    expect(project.exitCode).toBe(2);
    expect(project.err).toContain('scan failed');
  });
});
