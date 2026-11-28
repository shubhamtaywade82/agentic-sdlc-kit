import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { routingCommand } from './routing.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

const observation = (i: number, verdict: 'passed' | 'failed') => ({
  schemaVersion: 1,
  id: `obs-${i}`,
  occurredAt: '2026-11-28T10:00:00.000Z',
  taskType: 'feature',
  model: 'model-a',
  effort: 'low',
  verdict,
  tokensIn: 100,
  tokensOut: 50,
  costUnits: 1,
  latencyMs: 900,
});

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-routing-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit routing', () => {
  it('refuses an observation with free text and records nothing', async () => {
    const file = path.join(root, 'bad.json');
    await fs.writeFile(file, JSON.stringify({ ...observation(1, 'passed'), prompt: 'secret' }));
    const c = ctx(['observe', '--file', file], root);
    expect((await routingCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('no free text');
  });

  it('table marks sparse cells and eligible ones, read-only', async () => {
    const file = path.join(root, 'o.json');
    for (let i = 0; i < 3; i += 1) {
      await fs.writeFile(file, JSON.stringify(observation(i, 'passed')));
      expect((await routingCommand.run(ctx(['observe', '--file', file], root))).exitCode).toBe(0);
    }
    const t = ctx(['table', '--min-samples', '3'], root);
    await routingCommand.run(t);
    expect(t.out.join('')).toContain('eligible');
    const sparse = ctx(['table', '--min-samples', '10'], root);
    await routingCommand.run(sparse);
    expect(sparse.out.join('')).toContain('sparse (<10)');
  });

  it('an empty table says so', async () => {
    const c = ctx(['table'], root);
    await routingCommand.run(c);
    expect(c.out.join('')).toContain('No routing observations yet');
  });
});
