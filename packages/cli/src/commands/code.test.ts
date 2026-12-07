import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CODE_TOOLS, codeCommand, parseCodeArgv } from './code.js';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function capture(argv: string[], cwd: string) {
  const out: string[] = [];
  const err: string[] = [];
  const ctx = { argv, cwd, stdout: (s: string) => out.push(s), stderr: (s: string) => err.push(s) };
  return { ctx, out, err };
}

describe('parseCodeArgv', () => {
  it('maps exactly the kit_code_* tools, without their prefix', () => {
    expect(CODE_TOOLS).toEqual(
      expect.arrayContaining(['health', 'search', 'graph', 'symbol', 'source', 'path', 'impact', 'changed_impact', 'explain', 'context']),
    );
    expect(CODE_TOOLS.every((t) => !t.startsWith('kit_'))).toBe(true);
    expect(CODE_TOOLS).not.toContain('next');
  });

  it('parses a tool with JSON args and a project directory', () => {
    const parsed = parseCodeArgv(['search', '--args', '{"query":"Order"}', '--project', '/tmp/app']);
    expect(parsed).toEqual({ ok: true, value: { tool: 'search', args: { query: 'Order' }, project: '/tmp/app' } });
  });

  it('defaults the args to an empty object and the project to undefined', () => {
    expect(parseCodeArgv(['health'])).toEqual({ ok: true, value: { tool: 'health', args: {}, project: undefined } });
  });

  it.each([
    [[], /unknown or missing code tool/],
    [['next'], /unknown or missing code tool: next/],
    [['search', '--format', 'text'], /unknown argument: --format/],
    [['search', '--args'], /--args needs a value/],
    [['search', '--args', '--project'], /--args needs a value/],
    [['search', '--args', '{not json'], /--args must be a JSON value/],
  ])('refuses %j', (argv, message) => {
    const parsed = parseCodeArgv(argv);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.message).toMatch(message);
  });
});

describe('codeCommand', () => {
  it('prints usage on stdout and exits 0 for --help', async () => {
    const { ctx, out } = capture(['--help'], tmpdir());
    const result = await codeCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    expect(out.join('')).toMatch(/Usage: kit code <tool>/);
  });

  it('refuses an unknown tool with exit 2 and nothing on stdout', async () => {
    const { ctx, out, err } = capture(['explode'], tmpdir());
    const result = await codeCommand.run(ctx);
    expect(result.exitCode).toBe(2);
    expect(out).toEqual([]);
    expect(err.join('')).toMatch(/unknown or missing code tool: explode/);
  });

  it('reports the disabled state as one ok JSON object when the project selects no provider', async () => {
    const root = mkdtempSync(join(tmpdir(), 'kit-code-cli-'));
    dirs.push(root);
    const { ctx, out } = capture(['health'], root);
    const result = await codeCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const line = JSON.parse(out.join('')) as { ok: boolean; tool: string; result: { status: string } };
    expect(line).toMatchObject({ ok: true, tool: 'health', result: { status: 'disabled' } });
  });
});
