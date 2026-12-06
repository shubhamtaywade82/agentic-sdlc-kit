// `kit memory --engineering`: graduation state and the bench evidence behind it, read from the canonical
// engineering store (issue #47, ADR-0030).
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BenchDeltaSchema,
  EngineeringMemoryEntrySchema,
  type EngineeringMemoryEntry,
} from '@agentic-sdlc-kit/contracts';
import { writeEngineeringMemory } from '@agentic-sdlc-kit/core';
import { memoryCommand } from './memory.js';
import type { CommandContext } from './types.js';

const makeCtx = (argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
};

const DELTA = BenchDeltaSchema.parse({
  suiteName: 'tooling-suite',
  suiteVersion: '1.0.0',
  split: 'holdout',
  baselineSuccessRate: 0.5,
  candidateSuccessRate: 0.7,
  successDelta: 0.2,
  successDeltaLowerBound: 0.05,
  successDeltaUpperBound: 0.35,
  costDeltaPct: 1.5,
  holdoutRuns: 12,
  reportDigest: 'c'.repeat(64),
  evaluatedAt: '2026-12-06T00:00:00.000Z',
});

const entry = (id: string, overrides: Record<string, unknown> = {}): EngineeringMemoryEntry =>
  EngineeringMemoryEntrySchema.parse({
    schemaVersion: 1,
    id,
    level: 'semantic',
    scope: 'project',
    scopeId: 'project',
    title: `${id} title`,
    content: 'Services return a result object.',
    source: { episodeIds: [], derivation: 'automatic' },
    confidence: 0.8,
    createdAt: '2026-12-01T00:00:00.000Z',
    tags: [],
    ...overrides,
  });

const roots: string[] = [];
async function seed(entries: EngineeringMemoryEntry[]): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-memory-eng-'));
  roots.push(root);
  expect((await writeEngineeringMemory(root, entries)).ok).toBe(true);
  return root;
}

afterEach(async () => {
  for (const root of roots.splice(0)) await fs.rm(root, { recursive: true, force: true });
});

describe('kit memory --engineering', () => {
  it('shows a graduated entry with its state and the bench evidence behind it', async () => {
    const root = await seed([entry('ARCH-G-001', { lifecycle: { state: 'graduated', consecutiveRegressions: 0, delta: DELTA } })]);
    const c = makeCtx(['--engineering'], root);
    expect((await memoryCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('[SEMANTIC] ARCH-G-001 (project) - state: graduated');
    expect(text).toContain(
      'tooling-suite@1.0.0 hold-out 0.500 -> 0.700 (delta +0.200, 95% CI [+0.050, +0.350]), 12 runs, cost +1.5%',
    );
    expect(text).toContain('report sha256:cccccccccccc');
  });

  it('shows an entry with no bench delta as having no evidence', async () => {
    const root = await seed([entry('ARCH-C-001')]);
    const c = makeCtx(['--engineering'], root);
    await memoryCommand.run(c);
    expect(c.out.join('')).toContain('state: candidate');
    expect(c.out.join('')).toContain('evidence: none (no hold-out bench delta recorded)');
  });

  it('shows a suspect entry with its consecutive regression count', async () => {
    const regressing = BenchDeltaSchema.parse({
      ...DELTA,
      successDelta: -0.1,
      successDeltaLowerBound: -0.2,
      successDeltaUpperBound: -0.02,
      candidateSuccessRate: 0.4,
    });
    const root = await seed([entry('ARCH-S-001', { lifecycle: { state: 'suspect', consecutiveRegressions: 1, delta: regressing } })]);
    const c = makeCtx(['--engineering'], root);
    await memoryCommand.run(c);
    expect(c.out.join('')).toContain('state: suspect, regressions 1');
    expect(c.out.join('')).toContain('(delta -0.100, 95% CI [-0.200, -0.020])');
  });

  it('filters by the query against title and content', async () => {
    const root = await seed([
      entry('ARCH-A-001', { content: 'Services return a result object.' }),
      entry('ARCH-B-001', { content: 'Keep contracts dependency-free.' }),
    ]);
    const c = makeCtx(['--engineering', 'contracts'], root);
    await memoryCommand.run(c);
    const text = c.out.join('');
    expect(text).toContain('ARCH-B-001');
    expect(text).not.toContain('ARCH-A-001');
  });

  it('emits the entries with their lifecycle as JSON', async () => {
    const root = await seed([entry('ARCH-G-002', { lifecycle: { state: 'graduated', consecutiveRegressions: 0, delta: DELTA } })]);
    const c = makeCtx(['--engineering', '--json'], root);
    expect((await memoryCommand.run(c)).exitCode).toBe(0);
    const payload = JSON.parse(c.out.join('')) as EngineeringMemoryEntry[];
    expect(payload[0]?.id).toBe('ARCH-G-002');
    expect(payload[0]?.lifecycle?.state).toBe('graduated');
  });

  it('says so when the engineering store is empty', async () => {
    const root = await seed([]);
    const c = makeCtx(['--engineering'], root);
    await memoryCommand.run(c);
    expect(c.out.join('')).toContain('No matching engineering memory entries.');
  });
});
