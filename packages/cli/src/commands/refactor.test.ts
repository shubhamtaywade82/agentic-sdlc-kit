// packages/cli/src/commands/refactor.test.ts
//
// CLI-layer tests for `kit refactor`: the informational surface of the
// M9 refactoring workflow — exit code, lifecycle description, and the
// behavioral-preservation constraints.
import { describe, expect, it } from 'vitest';
import { refactorCommand } from './refactor.js';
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

describe('kit refactor', () => {
  it('exits 0 and prints the workflow guidance', () => {
    const ctx = makeCtx([]);
    const result = refactorCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('kit refactor — Refactoring workflow');
    expect(text).toContain('driven by your AI assistant');
    expect(text).toContain('/kit:refactor <target module and goal>');
  });

  it('lists the M9 lifecycle stages', () => {
    const ctx = makeCtx([]);
    refactorCommand.run(ctx);
    const text = ctx.out.join('');
    expect(text).toContain('characterization-tests');
    expect(text).toContain('incremental-refactor');
    expect(text).toContain('regression-testing');
  });

  it('states the behavior-preservation constraints', () => {
    const ctx = makeCtx([]);
    refactorCommand.run(ctx);
    const text = ctx.out.join('');
    expect(text).toContain('Preserve observable behavior');
    expect(text).toContain('Establish baseline tests before structural changes');
    expect(text).toContain('Do not use a design pattern simply because it exists');
  });

  it('never writes to stderr', () => {
    const ctx = makeCtx([]);
    refactorCommand.run(ctx);
    expect(ctx.err.join('')).toBe('');
  });
});
