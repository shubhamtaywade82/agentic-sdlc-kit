// packages/cli/src/commands/doctor-hygiene.test.ts
//
// P2.4: `kit doctor` reports machinery state that git would see, and only reports it. The fixtures are real git
// repositories, so every answer comes from git rather than from a mock.
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { attachCommand } from './attach.js';
import { checkHygiene } from './doctor-hygiene.js';
import { doctorCommand } from './doctor.js';
import type { CommandContext } from './types.js';

let repo: string;

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-hygiene-'));
  execFileSync('git', ['init', '-q', repo]);
});

afterEach(async () => {
  await fs.rm(repo, { recursive: true, force: true });
});

async function writeMachinery(rel = '.ai-kit/state/memory.json'): Promise<void> {
  await fs.mkdir(path.dirname(path.join(repo, rel)), { recursive: true });
  await fs.writeFile(path.join(repo, rel), '{}\n', 'utf8');
}

async function exists(rel: string): Promise<boolean> {
  return fs.lstat(path.join(repo, rel)).then(
    () => true,
    () => false,
  );
}

describe('checkHygiene', () => {
  it('has nothing to hide outside a git repository', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-hygiene-plain-'));
    try {
      const result = await checkHygiene(plain);
      expect(result).toMatchObject({ status: 'ok', exposed: [] });
      expect(result.msg).toContain('not a git repository');
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });

  it('reports ok when no machinery state exists', async () => {
    expect(await checkHygiene(repo)).toMatchObject({ status: 'ok', exposed: [] });
  });

  it('warns about machinery that git would see, and suggests attaching globally', async () => {
    await writeMachinery();
    const result = await checkHygiene(repo);
    expect(result.status).toBe('WARN');
    expect(result.exposed).toEqual(['.ai-kit/state']);
    expect(result.msg).toContain('.ai-kit/state (untracked)');
    expect(result.msg).toContain("run 'kit attach global'");
  });

  it('treats machinery hidden by `kit attach local` as not exposed', async () => {
    await writeMachinery();
    expect(await checkHygiene(repo)).toMatchObject({ status: 'WARN', exposed: ['.ai-kit/state'] });
    const attach = { argv: ['local'], cwd: repo, stdout: () => {}, stderr: () => {} };
    expect((await attachCommand.run(attach)).exitCode).toBe(0);
    expect(await checkHygiene(repo)).toMatchObject({ status: 'ok', exposed: [] });
  });

  it('treats machinery covered by the project .gitignore as not exposed', async () => {
    await fs.writeFile(path.join(repo, '.gitignore'), '.ai-kit/\n', 'utf8');
    await writeMachinery();
    expect(await checkHygiene(repo)).toMatchObject({ status: 'ok', exposed: [] });
  });

  it('labels machinery that is already tracked, because ignoring it would not hide it', async () => {
    await writeMachinery();
    execFileSync('git', ['-C', repo, 'add', '.ai-kit/state/memory.json']);
    const result = await checkHygiene(repo);
    expect(result.status).toBe('WARN');
    expect(result.msg).toContain('.ai-kit/state (tracked)');
  });

  it('never writes to the repository: no .gitignore, and no change to existing state', async () => {
    await writeMachinery();
    const before = await fs.readFile(path.join(repo, '.ai-kit/state/memory.json'), 'utf8');
    await checkHygiene(repo);
    expect(await exists('.gitignore')).toBe(false);
    expect(await fs.readFile(path.join(repo, '.ai-kit/state/memory.json'), 'utf8')).toBe(before);
  });
});

describe('kit doctor hygiene row', () => {
  it('prints the hygiene row and does not fail the doctor for visible machinery', async () => {
    await writeMachinery();
    const out: string[] = [];
    const ctx: CommandContext & { out: string[] } = {
      argv: [],
      cwd: repo,
      stdout: (s) => void out.push(s),
      stderr: () => {},
      out,
    };
    await doctorCommand.run(ctx);
    const row = (out[0] ?? '').split('\n').find((line) => line.startsWith('  hygiene')) ?? '';
    expect(row).toContain('visible to git');
    expect(row).toContain('[WARN]');
    expect(row).not.toContain('[FAIL]');
  });
});
