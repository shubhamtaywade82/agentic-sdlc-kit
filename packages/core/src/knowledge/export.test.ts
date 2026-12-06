// Cross-repository export (ADR-0027, ADR-0030): graduated entries only, dry-run, secret-scanned, nothing leaves.
import { access, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BenchDeltaSchema, EngineeringMemoryEntrySchema, type EngineeringMemoryEntry } from '@agentic-sdlc-kit/contracts';
import { detectSecrets } from '../secret-guard/detector.js';
import { writeEngineeringMemory } from '../learning/engineering-store.js';
import { buildExportManifest, knowledgeExportDryRun } from './export.js';

vi.mock('../secret-guard/detector.js', async (importOriginal) => {
  const actual = await importOriginal<{ detectSecrets: typeof detectSecrets }>();
  return { ...actual, detectSecrets: vi.fn(actual.detectSecrets) };
});

const DELTA = BenchDeltaSchema.parse({
  suiteName: 'tooling-suite',
  suiteVersion: '1.0.0',
  split: 'holdout',
  baselineSuccessRate: 0.5,
  candidateSuccessRate: 0.7,
  successDelta: 0.2,
  successDeltaLowerBound: 0.15,
  successDeltaUpperBound: 0.25,
  costDeltaPct: 1,
  holdoutRuns: 12,
  reportDigest: 'a'.repeat(64),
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

const graduated = (id: string, overrides: Record<string, unknown> = {}): EngineeringMemoryEntry =>
  entry(id, { lifecycle: { state: 'graduated', consecutiveRegressions: 0, delta: DELTA }, ...overrides });

describe('the export manifest', () => {
  it('shares nothing without a graduated entry: an unmeasured entry stays local', () => {
    const m = buildExportManifest([entry('ARCH-A-001'), entry('ARCH-B-001')], 'tooling');
    expect(m.shared).toEqual([]);
    expect(m.keptLocal).toBe(2);
  });

  it('shares a graduated, clean entry', () => {
    const m = buildExportManifest([graduated('ARCH-A-001')], 'tooling');
    expect(m.shared).toEqual([{ id: 'ARCH-A-001', title: 'ARCH-A-001 title' }]);
  });

  it('keeps every non-graduated state local, even one that carries a delta', () => {
    const regressing = {
      ...DELTA,
      successDelta: -0.1,
      successDeltaLowerBound: -0.15,
      successDeltaUpperBound: -0.05,
      candidateSuccessRate: 0.4,
    };
    const m = buildExportManifest(
      [
        entry('ARCH-CAND-001', { lifecycle: { state: 'candidate', consecutiveRegressions: 0, delta: DELTA } }),
        entry('ARCH-SUS-001', { lifecycle: { state: 'suspect', consecutiveRegressions: 1, delta: regressing } }),
        entry('ARCH-RET-001', { lifecycle: { state: 'retired', consecutiveRegressions: 2, delta: regressing } }),
      ],
      'tooling',
    );
    expect(m.shared).toEqual([]);
    expect(m.keptLocal).toBe(3);
  });

  it('refuses a graduated entry whose content holds a secret, naming the entry and not the secret', () => {
    const leaky = graduated('ARCH-LEAK-001', { content: 'Use the key AKIAIOSFODNN7EXAMPLE for the bucket.' });
    const m = buildExportManifest([leaky], 'tooling');
    expect(m.shared).toEqual([]);
    expect(m.refused).toEqual([{ id: 'ARCH-LEAK-001', reason: 'the content matched a secret pattern' }]);
    expect(JSON.stringify(m)).not.toContain('AKIAIOSFODNN7EXAMPLE');
  });

  it('refuses a graduated entry whose tags hold a secret', () => {
    const m = buildExportManifest([graduated('ARCH-TAG-001', { tags: ['AKIAIOSFODNN7EXAMPLE'] })], 'tooling');
    expect(m.refused).toEqual([{ id: 'ARCH-TAG-001', reason: 'the tags matched a secret pattern' }]);
  });

  it('refuses fail-closed when the scanner cannot run, and does not throw', () => {
    vi.mocked(detectSecrets).mockImplementationOnce(() => {
      throw new Error('scanner unavailable');
    });
    const m = buildExportManifest([graduated('ARCH-SCAN-001')], 'tooling');
    expect(m.shared).toEqual([]);
    expect(m.refused).toEqual([{ id: 'ARCH-SCAN-001', reason: 'the title could not be scanned' }]);
  });

  it('always reports zero files written, the count scanned, and the mode', () => {
    const m = buildExportManifest([entry('ARCH-A-001'), graduated('ARCH-B-001')], 'tooling');
    expect(m.filesWritten).toBe(0);
    expect(m.scanned).toBe(2);
    expect(m.mode).toBe('dry-run');
  });
});

describe('knowledgeExportDryRun', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'kit-export-'));
    const written = await writeEngineeringMemory(root, [graduated('ARCH-A-001'), entry('ARCH-B-001')]);
    expect(written.ok).toBe(true);
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('reads the memory store and reports the graduated entry, writing nothing new', async () => {
    const res = await knowledgeExportDryRun(root, 'tooling');
    expect(res.ok && res.value.shared.map((s) => s.id)).toEqual(['ARCH-A-001']);
    await expect(access(path.join(root, '.ai-kit', 'knowledge'))).rejects.toThrow();
  });

  it('exports nothing from an absent store', async () => {
    const empty = await mkdtemp(path.join(os.tmpdir(), 'kit-export-empty-'));
    try {
      const res = await knowledgeExportDryRun(empty, 'tooling');
      expect(res.ok && res.value.shared).toEqual([]);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });

  it('refuses a namespace that is not a short kebab-case name', async () => {
    expect((await knowledgeExportDryRun(root, '../etc')).ok).toBe(false);
    expect((await knowledgeExportDryRun(root, 'Trading_Systems')).ok).toBe(false);
  });
});
