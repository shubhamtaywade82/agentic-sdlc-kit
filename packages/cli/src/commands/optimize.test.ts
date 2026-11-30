// packages/cli/src/commands/optimize.test.ts
//
// CLI-layer tests for `kit optimize`: the informational surface of the
// M9 optimization workflow — exit code, baseline invariant, and the
// guidance content the host workflow expects.
import { describe, expect, it } from 'vitest';
import { optimizeCommand } from './optimize.js';
import type { CommandContext } from './types.js';

const makeCtx = (argv: string[], cwd = '/'): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

describe('kit optimize', () => {
  it('exits 0 and prints the workflow guidance', () => {
    const ctx = makeCtx([]);
    const result = optimizeCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('kit optimize — Performance optimization workflow');
    expect(text).toContain('Expected lifecycle:');
    expect(text).toContain('baseline');
  });

  it('states the baseline measurement invariant', () => {
    const ctx = makeCtx([]);
    optimizeCommand.run(ctx);
    const text = ctx.out.join('');
    expect(text).toContain('performance optimization requires baseline');
    expect(text).toContain('without an established baseline');
  });

  it('declares its release status honestly', () => {
    const ctx = makeCtx([]);
    optimizeCommand.run(ctx);
    expect(ctx.out.join('')).toContain('Status: declared in 0.6.0');
  });

  it('never writes to stderr', () => {
    const ctx = makeCtx([]);
    optimizeCommand.run(ctx);
    expect(ctx.err.join('')).toBe('');
  });
});
