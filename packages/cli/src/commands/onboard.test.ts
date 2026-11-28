// packages/cli/src/commands/onboard.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { onboardCommand } from './onboard.js';

const execFileAsync = promisify(execFile);
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-onboard-'));
  await fs.writeFile(path.join(root, 'AGENTS.md'), '- Never commit secrets.\n');
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit onboard', () => {
  it('without --dry-run refuses outside git and writes nothing', async () => {
    const c = ctx([], root);
    expect((await onboardCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('git revision');
    await expect(fs.access(path.join(root, '.ai-kit'))).rejects.toThrow();
  });

  it('without --dry-run inside git adds proposed rules and a baseline', async () => {
    await execFileAsync('git', ['init', '-q'], { cwd: root });
    await execFileAsync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A'], { cwd: root });
    await execFileAsync(
      'git',
      ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'],
      { cwd: root },
    );
    const c = ctx([], root);
    expect((await onboardCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('proposed rules added');
    expect(text).toContain('Rules written:        ONB-AGENT-001');
    const rule = await fs.readFile(path.join(root, '.ai-kit', 'constitution', 'rules', 'ONB-AGENT-001.yml'), 'utf8');
    expect(rule).toContain('mode: off');
    expect(rule).toContain('status: proposed');
    await expect(fs.access(path.join(root, '.ai-kit', 'constitution', 'baseline.json'))).resolves.toBeUndefined();
  });

  it('--dry-run prints the report and states that nothing was written', async () => {
    const c = ctx(['--dry-run'], root);
    expect((await onboardCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('Onboarding dry run: nothing was written.');
    expect(text).toContain('Never commit secrets.');
    expect(text).toContain('Files written: 0');
  });

  it('--dry-run --json emits a report with filesWritten 0', async () => {
    const c = ctx(['--dry-run', '--json'], root);
    expect((await onboardCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.filesWritten).toBe(0);
    expect(parsed.candidates[0].statement).toBe('Never commit secrets.');
  });

  it('leaves the repository unchanged', async () => {
    const before = await fs.readdir(root);
    await onboardCommand.run(ctx(['--dry-run'], root));
    expect(await fs.readdir(root)).toEqual(before);
  });

  it('shows help', async () => {
    const c = ctx(['--help'], root);
    expect((await onboardCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('Usage: kit onboard');
  });
});
