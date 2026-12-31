import { describe, it, expect, afterEach } from 'vitest';
import { llmCommand } from './llm.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], env: Record<string, string> = {}): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  const base = {
    cwd: process.cwd(),
    argv,
    stdout: (s: string) => out.push(s),
    stderr: (s: string) => err.push(s),
    env: { ...process.env, ...env },
  };
  (base as Record<string, unknown>).out = out;
  (base as Record<string, unknown>).err = err;
  return base as unknown as CommandContext & { out: string[]; err: string[] };
}

describe('kit llm', () => {
  const prev = process.env.KIT_LLM_PROVIDER;
  afterEach(() => {
    if (prev === undefined) delete process.env.KIT_LLM_PROVIDER;
    else process.env.KIT_LLM_PROVIDER = prev;
  });

  it('reports disabled when KIT_LLM_PROVIDER=none', async () => {
    process.env.KIT_LLM_PROVIDER = 'none';
    const c = ctx(['status']);
    const r = await llmCommand.run(c);
    expect(r.exitCode).toBe(0);
    expect(c.out.join('\n')).toContain('disabled');
  });

  it('shows help', async () => {
    const c = ctx(['--help']);
    const r = await llmCommand.run(c);
    expect(r.exitCode).toBe(0);
    expect(c.out.join('\n')).toContain('kit llm');
  });
});