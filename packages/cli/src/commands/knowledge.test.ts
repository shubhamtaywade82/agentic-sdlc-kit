import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BenchDeltaSchema, EngineeringMemoryEntrySchema, type EngineeringMemoryEntry } from '@agentic-sdlc-kit/contracts';
import { writeEngineeringMemory } from '@agentic-sdlc-kit/core';
import { knowledgeCommand } from './knowledge.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-knowledge-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit knowledge export', () => {
  it('refuses an export with neither --dry-run nor --bundle: there is no transport', async () => {
    const c = ctx(['export', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(c)).exitCode).toBe(2);
    expect(c.err.join('')).toContain('there is no transport');
  });

  it('requires a namespace', async () => {
    expect((await knowledgeCommand.run(ctx(['export', '--dry-run'], root))).exitCode).toBe(2);
  });

  it('a dry run with no constitution shares nothing and writes nothing', async () => {
    const c = ctx(['export', '--dry-run', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('nothing written, nothing sent');
    await expect(fs.access(path.join(root, '.ai-kit', 'knowledge'))).rejects.toThrow();
  });
});

const DELTA = BenchDeltaSchema.parse({
  suiteName: 'tooling-suite',
  suiteVersion: '1.0.0',
  split: 'holdout',
  baselineSuccessRate: 0.5,
  candidateSuccessRate: 0.7,
  successDelta: 0.2,
  successDeltaLowerBound: 0.05,
  successDeltaUpperBound: 0.35,
  costDeltaPct: 1,
  holdoutRuns: 120,
  reportDigest: 'e'.repeat(64),
  evaluatedAt: '2026-12-06T00:00:00.000Z',
});

const memory = (id: string, graduatedEntry: boolean): EngineeringMemoryEntry =>
  EngineeringMemoryEntrySchema.parse({
    schemaVersion: 1,
    id,
    level: 'semantic',
    scope: 'project',
    scopeId: 'project',
    title: `${id} title`,
    content: 'Services return a result object.',
    source: { episodeIds: ['run-7'], derivation: 'automatic' },
    confidence: 0.8,
    createdAt: '2026-12-01T00:00:00.000Z',
    tags: [],
    ...(graduatedEntry ? { lifecycle: { state: 'graduated', consecutiveRegressions: 0, delta: DELTA } } : {}),
  });

describe('kit knowledge export --bundle and import --bundle', () => {
  const bundleFile = (name: string): string => path.join(root, name);

  it('writes only the graduated entries, without their local episode ids, and refuses to overwrite', async () => {
    expect((await writeEngineeringMemory(root, [memory('ARCH-B-001', true), memory('ARCH-B-002', false)])).ok).toBe(true);
    const c = ctx(['export', '--bundle', 'out.json', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('Nothing was sent');
    const written = JSON.parse(await fs.readFile(bundleFile('out.json'), 'utf8')) as { entries: { id: string; source: { episodeIds: string[] } }[] };
    expect(written.entries.map((e) => e.id)).toEqual(['ARCH-B-001']);
    expect(written.entries[0]?.source.episodeIds).toEqual([]);

    const again = ctx(['export', '--bundle', 'out.json', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(again)).exitCode).toBe(1);
    expect(again.err.join('')).toContain('refusing to overwrite');
  });

  it('imports a bundle into its namespace, and a second import leaves it unchanged', async () => {
    expect((await writeEngineeringMemory(root, [memory('ARCH-I-001', true)])).ok).toBe(true);
    await knowledgeCommand.run(ctx(['export', '--bundle', 'in.json', '--namespace', 'tooling'], root));
    const first = ctx(['import', '--bundle', 'in.json', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(first)).exitCode).toBe(0);
    expect(first.out.join('')).toContain('1 added, 0 unchanged');
    const second = ctx(['import', '--bundle', 'in.json', '--namespace', 'tooling'], root);
    await knowledgeCommand.run(second);
    expect(second.out.join('')).toContain('0 added, 1 unchanged');
  });

  it('refuses a bundle edited after it was written, and imports nothing', async () => {
    expect((await writeEngineeringMemory(root, [memory('ARCH-T-001', true)])).ok).toBe(true);
    await knowledgeCommand.run(ctx(['export', '--bundle', 'tamper.json', '--namespace', 'tooling'], root));
    const raw = JSON.parse(await fs.readFile(bundleFile('tamper.json'), 'utf8')) as { entries: { content: string }[] };
    raw.entries[0] = { ...raw.entries[0], content: 'Edited by hand.' } as { content: string };
    await fs.writeFile(bundleFile('tamper.json'), JSON.stringify(raw));
    const c = ctx(['import', '--bundle', 'tamper.json', '--namespace', 'tooling'], root);
    expect((await knowledgeCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('digest does not match');
    await expect(fs.access(path.join(root, '.ai-kit', 'state', 'shared', 'tooling', 'entries.json'))).rejects.toThrow();
  });

  it('import needs a bundle and a namespace', async () => {
    expect((await knowledgeCommand.run(ctx(['import', '--namespace', 'tooling'], root))).exitCode).toBe(2);
    expect((await knowledgeCommand.run(ctx(['import', '--bundle', 'x.json'], root))).exitCode).toBe(2);
  });
});

