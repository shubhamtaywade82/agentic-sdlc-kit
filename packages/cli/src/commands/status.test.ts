import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { statusCommand } from './status.js';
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
    stdout: (s: string) => {
      lines.push(s);
    },
    stderr: (s: string) => {
      lines.push(`ERR: ${s}`);
    },
    get output() {
      return lines.join('\n');
    },
  } as CommandContext & { output: string };
}

describe('status command', () => {
  it('prints ecosystem status', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-status-'));
    dirs.push(root);
    const c = ctx(root, []);
    const result = await statusCommand.run(c);
    expect(result.exitCode).toBe(0);
    expect(c.output).toContain('NEMESIS ecosystem');
  });

  it('prints JSON when requested', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-status-'));
    dirs.push(root);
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
    const c = ctx(root, ['--json']);
    const result = await statusCommand.run(c);
    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(c.output);
    expect(parsed.config.gateMode).toBe('warn');
    expect(parsed.ecosystem.components).toBeTruthy();
  });

  it.each<[string, (file: string) => void, string]>([
    ['not JSON', (file) => writeFileSync(file, '{ not json'), 'is not valid JSON'],
    ['a JSON array', (file) => writeFileSync(file, '[]'), 'is not a JSON object'],
    ['a directory', (file) => mkdirSync(file), 'cannot be read'],
  ])(
    'reports a config that is %s as unreadable, never as missing',
    async (_label, make, reason) => {
      const root = mkdtempSync(path.join(tmpdir(), 'kit-status-'));
      dirs.push(root);
      mkdirSync(path.join(root, '.agentic-mods'), { recursive: true });
      make(path.join(root, '.agentic-mods', 'config.json'));
      const text = ctx(root, []);
      expect((await statusCommand.run(text)).exitCode).toBe(0);
      expect(text.output).toContain(`.agentic-mods/config.json ${reason}`);
      expect(text.output).not.toContain('no .agentic-mods/config.json');
      const json = ctx(root, ['--json']);
      await statusCommand.run(json);
      expect(JSON.parse(json.output).config.state).toBe('unreadable');
    },
  );

  it('escapes control characters from a pack lock in the ecosystem rows', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-status-'));
    dirs.push(root);
    mkdirSync(path.join(root, '.ai-kit'), { recursive: true });
    writeFileSync(path.join(root, '.ai-kit', 'packs.lock.json'), '\u001b{');
    const c = ctx(root, []);
    await statusCommand.run(c);
    expect(c.output).not.toContain('\u001b');
    expect(c.output).toContain('\\u001b');
  });

  it('escapes C1 and DEL characters in a firewall mode read from the repository', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-status-'));
    dirs.push(root);
    mkdirSync(path.join(root, '.agentic-mods'), { recursive: true });
    writeFileSync(
      path.join(root, '.agentic-mods', 'config.json'),
      JSON.stringify({ firewall: { mode: '\u009b\u007f' } }),
    );
    const c = ctx(root, []);
    await statusCommand.run(c);
    expect(c.output).toContain('firewall="\\u009b\\u007f"');
    expect(c.output).not.toMatch(/[\u007f\u0080-\u009f]/);
  });
});
