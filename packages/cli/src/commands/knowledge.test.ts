import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { knowledgeCommand } from './knowledge.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-knowledge-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit knowledge export', () => {
  it('refuses to run without --dry-run: there is no transport', async () => {
    const c = ctx(['export', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(c)).exitCode).toBe(2);
    expect(c.err.join('')).toContain('only --dry-run exists');
  });

  it('requires a namespace', async () => {
    expect((await knowledgeCommand.run(ctx(['export', '--dry-run'], root))).exitCode).toBe(2);
  });

  it('a dry run with no constitution shares nothing and writes nothing', async () => {
    const c = ctx(['export', '--dry-run', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('nothing written, nothing sent');
    await expect(fs.access(path.join(root, '.ai-kit', 'knowledge'))).rejects.toThrow();
  });
});
