import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { hostCapabilitiesCommand } from './host-capabilities.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('host capabilities command', () => {
  it('prints the matrix', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-hostcap-'));
    dirs.push(root);
    const lines: string[] = [];
    const result = await hostCapabilitiesCommand.run({
      argv: [],
      cwd: root,
      stdout: (s: string) => lines.push(s),
      stderr: (s: string) => lines.push(`ERR: ${s}`),
    } as any);
    expect(result.exitCode).toBe(0);
    expect(lines.join('\n')).toContain('Capability');
    expect(lines.join('\n')).toContain('Claude');
  });

  it('prints JSON', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kit-hostcap-'));
    dirs.push(root);
    const lines: string[] = [];
    const result = await hostCapabilitiesCommand.run({
      argv: ['--json'],
      cwd: root,
      stdout: (s: string) => lines.push(s),
      stderr: (s: string) => lines.push(`ERR: ${s}`),
    } as any);
    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(lines.join('\n'));
    expect(parsed).toHaveLength(8);
  });
});
