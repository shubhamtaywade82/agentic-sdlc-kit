// packages/cli/src/commands/cockpit.test.ts
import { afterEach, describe, expect, it } from 'vitest';
import { cockpitCommand } from './cockpit.js';
import type { CommandContext } from './types.js';

function ctx(cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv: [], cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

const originalIsTTY = process.stdout.isTTY;
const setTTY = (value: boolean) => Object.defineProperty(process.stdout, 'isTTY', { value, configurable: true });

afterEach(() => setTTY(originalIsTTY));

describe('kit cockpit', () => {
  it('should print the plain dashboard when stdout is not a TTY', async () => {
    setTTY(false);
    const c = ctx(process.cwd());
    const result = await cockpitCommand.run(c);
    expect(result.exitCode).toBe(0);
    expect(c.out.join('')).toContain('repository:');
  });

  it('should exit 1 with an install hint when the cockpit package is missing', async () => {
    setTTY(true);
    const c = ctx(process.cwd());
    const result = await cockpitCommand.run(c);
    expect(result.exitCode).toBe(1);
    expect(c.err.join('')).toContain('@agentic-mods/cockpit is not installed');
  });
});
