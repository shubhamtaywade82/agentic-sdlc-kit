import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { securityCommand } from './security.js';
import type { CommandContext } from './types.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function ctx(root: string, argv: string[]): CommandContext & { output: string } {
  const lines: string[] = [];
  return {
    argv,
    cwd: root,
    stdout: (s: string) => lines.push(s),
    stderr: (s: string) => lines.push(`ERR: ${s}`),
    get output() { return lines.join('\n'); },
  };
}

describe('security command', () => {
  it('fails when config is missing', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-sec-'));
    dirs.push(root);
    const c = ctx(root, ['check']);
    const result = await securityCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.output).toContain('[FAIL] config');
  });

  it('passes with valid config', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-sec-'));
    dirs.push(root);
    mkdirSync(path.join(root, '.agentic-mods'), { recursive: true });
    mkdirSync(path.join(root, '.ai-kit'), { recursive: true });
    writeFileSync(path.join(root, '.ai-kit', 'project.yml'), 'name: test\n');
    writeFileSync(path.join(root, '.agentic-mods', 'config.json'), JSON.stringify({
      evidence: { gateMode: 'warn' },
      contract: { mode: 'warn' },
      architecture: { mode: 'warn', layers: [] },
      firewall: { mode: 'warn', allowHosts: [], allowProcesses: [] },
    }));
    const c = ctx(root, ['check']);
    const result = await securityCommand.run(c);
    expect(result.exitCode).toBe(0);
    expect(c.output).toContain('[ok] secrets');
  });

  it('fails when an obvious secret is present', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-sec-'));
    dirs.push(root);
    mkdirSync(path.join(root, '.ai-kit'), { recursive: true });
    writeFileSync(path.join(root, '.ai-kit', 'project.yml'), 'name: test\n');
    mkdirSync(path.join(root, '.agentic-mods'), { recursive: true });
    writeFileSync(path.join(root, '.agentic-mods', 'config.json'), JSON.stringify({
      evidence: { gateMode: 'warn' },
      contract: { mode: 'warn' },
      architecture: { mode: 'warn', layers: [] },
      firewall: { mode: 'warn', allowHosts: [], allowProcesses: [] },
    }));
    writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' }));
    const c = ctx(root, ['check']);
    const result = await securityCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.output).toContain('[FAIL] secrets');
  });
});
