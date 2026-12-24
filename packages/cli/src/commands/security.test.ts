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

function ctx(root: string, argv: string[]): CommandContext & { readonly output: string } {
  const lines: string[] = [];
  return {
    argv,
    cwd: root,
    stdout: (s: string) => lines.push(s),
    stderr: (s: string) => lines.push(`ERR: ${s}`),
    get output() {
      return lines.join('\n');
    },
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
    writeFileSync(
      path.join(root, '.agentic-mods', 'config.json'),
      JSON.stringify({
        evidence: { gateMode: 'warn' },
        contract: { mode: 'warn' },
        architecture: { mode: 'warn', layers: [] },
        firewall: { mode: 'warn', allowHosts: [], allowProcesses: [] },
      }),
    );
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
    writeFileSync(
      path.join(root, '.agentic-mods', 'config.json'),
      JSON.stringify({
        evidence: { gateMode: 'warn' },
        contract: { mode: 'warn' },
        architecture: { mode: 'warn', layers: [] },
        firewall: { mode: 'warn', allowHosts: [], allowProcesses: [] },
      }),
    );
    writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ token: `ghp_${'a'.repeat(36)}` }));
    const c = ctx(root, ['check']);
    const result = await securityCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.output).toContain('[FAIL] secrets');
  });
});

describe('security command: unreadable config', () => {
  it('fails the config check when the config is not JSON, and quotes an odd firewall mode', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-sec-'));
    dirs.push(root);
    mkdirSync(path.join(root, '.agentic-mods'), { recursive: true });
    writeFileSync(path.join(root, '.agentic-mods', 'config.json'), '{ not json');
    const broken = ctx(root, ['check']);
    expect((await securityCommand.run(broken)).exitCode).toBe(1);
    expect(broken.output).toContain('[FAIL] config: .agentic-mods/config.json is not valid JSON');

    writeFileSync(
      path.join(root, '.agentic-mods', 'config.json'),
      JSON.stringify({ firewall: { mode: 'off\u001b[2J' } }),
    );
    const odd = ctx(root, ['check']);
    await securityCommand.run(odd);
    expect(odd.output).toContain('[FAIL] firewall: firewall mode: "off\\u001b[2J"');
  });

  it('escapes C1 and DEL characters in a firewall mode, which JSON.stringify leaves raw', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-sec-'));
    dirs.push(root);
    mkdirSync(path.join(root, '.agentic-mods'), { recursive: true });
    writeFileSync(
      path.join(root, '.agentic-mods', 'config.json'),
      JSON.stringify({ firewall: { mode: '\u009b\u007f' } }),
    );
    const c = ctx(root, ['check']);
    await securityCommand.run(c);
    expect(c.output).toContain('[FAIL] firewall: firewall mode: "\\u009b\\u007f"');
    expect(c.output).not.toMatch(/[\u007f\u0080-\u009f]/);
  });
});
