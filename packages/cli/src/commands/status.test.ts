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
});
