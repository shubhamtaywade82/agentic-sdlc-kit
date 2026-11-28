// packages/cli/src/commands/context.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contextCommand } from './context.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-context-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit context', () => {
  it('prints the human summary and says when no files were given', async () => {
    const c = ctx([], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('Constitution:  absent');
    expect(text).toContain('Files:         none given');
    expect(text).toContain('not evaluated');
  });

  it('--json emits a contract-valid context for the given files', async () => {
    const c = ctx(['--json', '--files', 'packages/core/src/a.ts'], root);
    expect((await contextCommand.run(c)).exitCode).toBe(0);
    const parsed = JSON.parse(c.out.join(''));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.files).toEqual(['packages/core/src/a.ts']);
  });

  it('reports an invalid profile as an error, not an empty context', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), 'schemaVersion: 1\nbogus: true\n');
    const c = ctx([], root);
    expect((await contextCommand.run(c)).exitCode).toBe(1);
  });
});
