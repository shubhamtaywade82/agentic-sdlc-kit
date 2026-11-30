import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScanReportSchema } from '@agentic-sdlc-kit/contracts';
import { scanRepo } from './repo-scan.js';

const run = promisify(execFile);
const SECRET = 'ABCPE1234F';

let dir: string;

async function git(...args: string[]): Promise<string> {
  const { stdout } = await run('git', ['-C', dir, ...args]);
  return stdout.trim();
}

async function commitAll(message: string): Promise<void> {
  await git('add', '-A');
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
    message,
  ]);
}

async function write(rel: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
  await writeFile(path.join(dir, rel), text);
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'improve-scan-'));
  await git('init', '-q');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('scanRepo', () => {
  it('scans tracked files and returns a schema-valid report', async () => {
    await write('a.txt', `pan ${SECRET}\n`);
    await write('b.txt', 'nothing here\n');
    await commitAll('init');
    const report = await scanRepo({ root: dir });
    expect(ScanReportSchema.safeParse(report).success).toBe(true);
    expect(report.mode).toBe('full');
    expect(report.findings.map((f) => [f.path, f.rule])).toEqual([['a.txt', 'pan']]);
    expect(JSON.stringify(report).includes(SECRET)).toBe(false);
  });

  it('with changedOnly scans only files changed since the base', async () => {
    await write('old.txt', `pan ${SECRET}\n`);
    await commitAll('init');
    const base = await git('rev-parse', 'HEAD');
    await write('new.txt', 'clean\n');
    await commitAll('add');
    const report = await scanRepo({ root: dir, changedOnly: base });
    expect(report.mode).toBe(`changed-since:${base}`);
    expect(report.scannedFiles).toBe(1);
    expect(report.findings).toEqual([]);
  });

  it('applies the ignore file given explicitly', async () => {
    await write('docs/example.md', `pan ${SECRET}\n`);
    await write('src/a.txt', 'ok\n');
    await commitAll('init');
    const ignoreFile = path.join(dir, 'ignore-from-default-branch.txt');
    await writeFile(ignoreFile, '# fixtures\ndocs/**\n');
    const report = await scanRepo({ root: dir, ignoreFile });
    expect(report.findings).toEqual([]);
  });

  it('reads .pii-scan-ignore from the root when no file is given', async () => {
    await write('docs/example.md', `pan ${SECRET}\n`);
    await write('.pii-scan-ignore', 'docs/**\n');
    await commitAll('init');
    const report = await scanRepo({ root: dir });
    expect(report.findings).toEqual([]);
  });

  it('a PR gate reports only what its own commit adds, not what the base already had', async () => {
    await write('legacy.txt', `pan ${SECRET}\n`);
    await commitAll('base');
    const base = await git('rev-parse', 'HEAD');
    await write('added.txt', `pan ${SECRET}\n`);
    await commitAll('pr');
    const report = await scanRepo({ root: dir, changedOnly: base });
    expect(report.findings.map((f) => f.path)).toEqual(['added.txt']);
  });

  it('skips binary files and counts them, without reading them as text', async () => {
    await write('img.bin', `\u0000pan ${SECRET}`);
    await commitAll('init');
    const report = await scanRepo({ root: dir });
    expect(report.skippedFiles).toBe(1);
    expect(report.findings).toEqual([]);
  });
});
