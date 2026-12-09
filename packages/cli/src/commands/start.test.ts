// packages/cli/src/commands/start.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startCommand } from './start.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
};

async function project(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-start-'));
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'demo', scripts: { test: 'node --test' } }),
  );
  return dir;
}

const exists = (p: string): Promise<boolean> =>
  fs.access(p).then(
    () => true,
    () => false,
  );

describe('kit start', () => {
  it('writes the profile and lists the hosts to choose from when no host is named', async () => {
    const dir = await project();
    const ctx = makeCtx([], dir);
    expect((await startCommand.run(ctx)).exitCode).toBe(0);
    expect(await exists(path.join(dir, '.ai-kit', 'project.yml'))).toBe(true);
    expect(ctx.out.join('\n')).toContain('kit start --host <claude-code|codex|cursor');
  });

  it('installs the agent procedure into the named host', async () => {
    const dir = await project();
    const ctx = makeCtx(['--host', 'aider', '--scope', 'project'], dir);
    expect((await startCommand.run(ctx)).exitCode).toBe(0);
    expect(await exists(path.join(dir, 'CONVENTIONS.md'))).toBe(true);
    expect(ctx.out.join('\n')).toContain('kit next --json');
  });

  it('takes the project path as the first positional argument', async () => {
    const dir = await project();
    const ctx = makeCtx([dir, '--host', 'aider', '--scope', 'project'], os.tmpdir());
    expect((await startCommand.run(ctx)).exitCode).toBe(0);
    expect(await exists(path.join(dir, 'CONVENTIONS.md'))).toBe(true);
  });

  it('takes the project path when no option is given', async () => {
    const dir = await project();
    const ctx = makeCtx([dir], os.tmpdir());
    expect((await startCommand.run(ctx)).exitCode).toBe(0);
    expect(await exists(path.join(dir, '.ai-kit', 'project.yml'))).toBe(true);
  });

  it('fails when --host has no value', async () => {
    const ctx = makeCtx(['--host'], await project());
    expect((await startCommand.run(ctx)).exitCode).toBe(1);
    expect(ctx.err.join('\n')).toContain('--host needs a value');
  });

  it('fails on an unknown host and says which', async () => {
    const ctx = makeCtx(['--host', 'nope'], await project());
    expect((await startCommand.run(ctx)).exitCode).toBe(1);
    expect(ctx.err.join('\n')).toContain("unknown host 'nope'");
  });
});
