import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendObservations, routingObservationsFile } from '@agentic-sdlc-kit/core';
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

describe('kit routing choose (#48, ADR-0054)', () => {
  const profileYaml = (...routing: string[]) =>
    ['schemaVersion: 1', 'name: demo', 'kind: application', 'stack:', '  - node', 'commands: {}', ...routing, ''].join('\n');
  const writeProfile = async (...routing: string[]) => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), profileYaml(...routing));
  };
  const choose = async (argv: string[]) => {
    const c = ctx(['choose', ...argv], root);
    const result = await routingCommand.run(c);
    return { ...result, out: c.out.join(''), err: c.err.join('') };
  };

  it('names no model without a profile or evidence, and says why in JSON', async () => {
    const r = await choose(['--task', 'feature', '--json']);
    expect(r.exitCode).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ mode: 'suggest-only', model: null, precedence: 'no-model' });
  });

  it('refuses a missing or unknown task type', async () => {
    expect((await choose([])).exitCode).toBe(2);
    expect((await choose(['--task', 'sprint'])).exitCode).toBe(2);
  });

  it('refuses a --model with no value, rather than deciding without the named model', async () => {
    const r = await choose(['--task', 'feature', '--model']);
    expect(r.exitCode).toBe(2);
    expect(r.out).toBe('');
    expect(r.err).toMatch(/--model needs a model identifier/);
  });

  it('refuses --model=<M>, rather than silently deciding the policy default', async () => {
    const r = await choose(['--task', 'feature', '--model=user-pick']);
    expect(r.exitCode).toBe(2);
    expect(r.out).toBe('');
    expect(r.err).toMatch(/use --model <M>, not --model=<M>/);
  });

  it('returns an explicit model unchanged, with no suggestion', async () => {
    const r = await choose(['--task', 'feature', '--model', 'user-pick', '--json']);
    expect(JSON.parse(r.out)).toMatchObject({ model: 'user-pick', precedence: 'explicit', suggestion: null });
  });

  it('suggest-only names the profile default and reports the evidence it would have chosen', async () => {
    await writeProfile('routing:', '  defaultModel: default-model', '  defaultEffort: medium');
    await appendObservations(root, Array.from({ length: 30 }, (_, i) => ({ ...observation(i, 'passed'), model: 'strong-model' })));
    const r = await choose(['--task', 'feature', '--json']);
    const decision = JSON.parse(r.out);
    expect(decision).toMatchObject({ mode: 'suggest-only', model: 'default-model', effort: 'medium', precedence: 'policy-default' });
    expect(decision.suggestion.model).toBe('strong-model');
  });

  it('prints a readable decision by default', async () => {
    await writeProfile('routing:', '  defaultModel: default-model');
    const r = await choose(['--task', 'feature']);
    expect(r.exitCode).toBe(0);
    expect(r.out).toMatch(/mode suggest-only: model default-model/);
    expect(r.out).toMatch(/precedence policy-default/);
  });

  it('refuses a routing section that does not parse, rather than deciding without it', async () => {
    await writeProfile('routing:', '  mode: sometimes');
    const r = await choose(['--task', 'feature']);
    expect(r.exitCode).toBe(1);
    expect(r.err).toMatch(/project\.yml is invalid/);
  });

  it('refuses a corrupt observation store', async () => {
    await appendObservations(root, [{ ...observation(1, 'passed') }]);
    await fs.appendFile(routingObservationsFile(root), 'not json\n');
    const r = await choose(['--task', 'feature']);
    expect(r.exitCode).toBe(1);
    expect(r.err).toMatch(/line 2/);
  });
});
