// The human-only registry lists only steps the CLI really has (ADR-0040).
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDispatcher } from './dispatcher.js';
import { HUMAN_ONLY_REGISTRY } from './human-only.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-registry-'));
  vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: path.join(dir, 'home') });
  vi.stubEnv('KIT_HOST', '');
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await fs.rm(dir, { recursive: true, force: true });
});

async function runAsUser(argv: string[]): Promise<string> {
  const out: string[] = [];
  const write = (s: string): void => void out.push(s);
  await createDispatcher().dispatch({ argv, cwd: dir, stdout: write, stderr: write });
  return out.join('');
}

describe('the human-only registry', () => {
  // The whole list, so a row cannot be added or dropped without this test saying which.
  it('protects exactly these steps', () => {
    const steps = HUMAN_ONLY_REGISTRY.map((e) =>
      [e.command, e.sub, e.flag].filter(Boolean).join(' '),
    );
    expect(steps).toEqual([
      'accept-changes',
      'lesson encode',
      'tune apply',
      'tune keep',
      'elicit --exempt',
      'verdict-key rotate',
      'bootstrap',
      'mod-profile',
      'config init',
      'approvals add',
      'red-exception',
    ]);
  });

  it.each(HUMAN_ONLY_REGISTRY.filter((e) => e.sub !== null))(
    'lists $command $sub, which the CLI has',
    async ({ command, sub }) => {
      const output = await runAsUser([command, sub!, 'X-1']);
      expect(output).not.toMatch(/unknown (action|subcommand|command)/);
    },
  );
});
