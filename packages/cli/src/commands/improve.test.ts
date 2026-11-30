import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScanReportSchema } from '@agentic-sdlc-kit/contracts';
import { improveCommand } from './improve.js';
import type { CommandContext } from './types.js';

const run = promisify(execFile);
const SECRET = 'ABCPE1234F';

let dir: string;

async function makeRepo(files: Record<string, string>): Promise<void> {
  await run('git', ['-C', dir, 'init', '-q']);
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await writeFile(path.join(dir, rel), text);
  }
  await run('git', ['-C', dir, 'add', '-A']);
  await run('git', [
    '-C',
    dir,
    '-c',
    'user.email=t@example.test',
    '-c',
    'user.name=t',
    'commit',
    '-q',
    '-m',
    'init',
  ]);
}

async function invoke(argv: string[]): Promise<{ exitCode: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const ctx: CommandContext = {
    argv,
    cwd: dir,
    stdout: (s) => (out += s),
    stderr: (s) => (err += s),
  };
  const result = await improveCommand.run(ctx);
  return { exitCode: result.exitCode, out, err };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'kit-improve-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('kit improve scan', () => {
  it('prints a schema-valid JSON report and exits 0 without --fail-on-findings', async () => {
    await makeRepo({ 'a.txt': `pan ${SECRET}\n` });
    const r = await invoke(['scan']);
    expect(r.exitCode).toBe(0);
    const report = JSON.parse(r.out);
    expect(ScanReportSchema.safeParse(report).success).toBe(true);
    expect(report.findings).toHaveLength(1);
  });

  it('exits 1 with --fail-on-findings when a finding is reported', async () => {
    await makeRepo({ 'a.txt': `pan ${SECRET}\n` });
    const r = await invoke(['scan', '--fail-on-findings']);
    expect(r.exitCode).toBe(1);
  });

  it('never prints the matched value in any format', async () => {
    await makeRepo({ 'a.txt': `pan ${SECRET}\n` });
    const json = await invoke(['scan', '--format', 'json']);
    const md = await invoke(['scan', '--format', 'md']);
    expect(json.out.includes(SECRET)).toBe(false);
    expect(md.out.includes(SECRET)).toBe(false);
    expect(md.out).toMatch(/Findings: \*\*1\*\*/);
  });

  it('says "No findings" for a clean repository', async () => {
    await makeRepo({ 'a.txt': 'clean\n' });
    const r = await invoke(['scan', '--format', 'md']);
    expect(r.exitCode).toBe(0);
    expect(r.out).toMatch(/No findings/);
  });

  it('honours --ignore globs given on the command line', async () => {
    await makeRepo({ 'docs/x.md': `pan ${SECRET}\n` });
    const r = await invoke(['scan', '--ignore', 'docs/**', '--fail-on-findings']);
    expect(r.exitCode).toBe(0);
  });

  it('rejects an unknown --format with exit 2 and a message', async () => {
    await makeRepo({ 'a.txt': 'clean\n' });
    const r = await invoke(['scan', '--format', 'xml']);
    expect(r.exitCode).toBe(2);
    expect(r.err).toMatch(/unknown --format/);
  });

  it('reports a git failure as exit 2 with no values', async () => {
    const r = await invoke(['scan', '--changed-only', 'no-such-ref']);
    expect(r.exitCode).toBe(2);
    expect(r.err).toMatch(/scan failed/);
  });
});

describe('kit improve dispatch', () => {
  it('prints help with exit 0 when asked', async () => {
    const r = await invoke(['--help']);
    expect(r.exitCode).toBe(0);
    expect(r.out).toMatch(/kit improve scan/);
  });

  it('exits 2 with no subcommand, and 2 for an unknown subcommand', async () => {
    expect((await invoke([])).exitCode).toBe(2);
    expect((await invoke(['frobnicate'])).exitCode).toBe(2);
  });
});
