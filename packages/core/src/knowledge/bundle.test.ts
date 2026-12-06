// Local knowledge bundles and the namespace import (issue #50, ADR-0027): verified, all-or-nothing on read,
// never overwriting, and never reaching the local engineering memory.
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BenchDeltaSchema,
  EngineeringMemoryEntrySchema,
  type EngineeringMemoryEntry,
  type KnowledgeBundle,
} from '@agentic-sdlc-kit/contracts';
import { readEngineeringMemory, writeEngineeringMemory } from '../learning/engineering-store.js';
import { buildKnowledgeBundle, bundleDigest, parseKnowledgeBundle } from './bundle.js';
import { importKnowledgeBundle, namespaceStorePath, readNamespaceEntries } from './namespace-store.js';

const NOW = new Date('2026-12-06T00:00:00.000Z');
const AWS_EXAMPLE_KEY = 'AKIAIOSFODNN7EXAMPLE';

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
  reportDigest: 'd'.repeat(64),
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
    source: { episodeIds: ['run-9'], derivation: 'automatic' },
    confidence: 0.8,
    createdAt: '2026-12-01T00:00:00.000Z',
    tags: [],
    ...overrides,
  });
const graduated = (id: string, overrides: Record<string, unknown> = {}): EngineeringMemoryEntry =>
  entry(id, { lifecycle: { state: 'graduated', consecutiveRegressions: 0, delta: DELTA }, ...overrides });

/** A bundle as it would sit on disk: serialised, then read back as plain JSON. */
const asFile = (bundle: KnowledgeBundle): unknown => JSON.parse(JSON.stringify(bundle));

function buildOk(entries: EngineeringMemoryEntry[], namespace = 'tooling'): KnowledgeBundle {
  const built = buildKnowledgeBundle(entries, namespace, NOW);
  if (!built.ok) throw new Error(built.error.message);
  return built.value.bundle;
}

/** A tampered copy whose digest is recomputed, so only the content check can refuse it. */
function resigned(bundle: KnowledgeBundle, entries: EngineeringMemoryEntry[]): unknown {
  return { ...asFile(bundle), entries, digest: bundleDigest(entries) };
}

describe('buildKnowledgeBundle', () => {
  it('includes only graduated entries, strips their episode ids, and counts the local ones', () => {
    const built = buildKnowledgeBundle([graduated('ARCH-A-001'), entry('ARCH-C-001')], 'tooling', NOW);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.bundle.entries.map((e) => e.id)).toEqual(['ARCH-A-001']);
    expect(built.value.bundle.entries[0]?.source.episodeIds).toEqual([]);
    expect(built.value.keptLocal).toBe(1);
    expect(built.value.scanned).toBe(2);
  });

  it('refuses a graduated entry that holds a secret, naming the entry and never the secret', () => {
    const built = buildKnowledgeBundle([graduated('ARCH-L-001', { content: `Use ${AWS_EXAMPLE_KEY} here.` })], 'tooling', NOW);
    expect(built.ok && built.value.refused).toEqual([{ id: 'ARCH-L-001', reason: 'the content matched a secret pattern' }]);
    expect(built.ok && built.value.bundle.entries).toEqual([]);
    expect(JSON.stringify(built)).not.toContain(AWS_EXAMPLE_KEY);
  });

  it('pins the digest to the entries it carries', () => {
    const bundle = buildOk([graduated('ARCH-D-001')]);
    expect(bundle.digest).toBe(bundleDigest(bundle.entries));
  });

  it('refuses a namespace that is not a short kebab-case name', () => {
    expect(buildKnowledgeBundle([], '../escape', NOW).ok).toBe(false);
  });
});

describe('parseKnowledgeBundle', () => {
  it('accepts a bundle as it was written', () => {
    const parsed = parseKnowledgeBundle(asFile(buildOk([graduated('ARCH-OK-001')])));
    expect(parsed.ok && parsed.value.entries.map((e) => e.id)).toEqual(['ARCH-OK-001']);
  });

  it('refuses a bundle whose content was edited after it was written', () => {
    const file = asFile(buildOk([graduated('ARCH-E-001')])) as KnowledgeBundle;
    const edited = { ...file, entries: [{ ...file.entries[0], content: 'Changed after the digest.' }] };
    const parsed = parseKnowledgeBundle(edited);
    expect(!parsed.ok && parsed.error.message).toContain('digest does not match');
  });

  it('refuses an entry that carries no graduated bench delta, even with a fresh digest', () => {
    const bundle = buildOk([graduated('ARCH-N-001')]);
    const ungraduated = { ...bundle.entries[0], lifecycle: undefined } as unknown as EngineeringMemoryEntry;
    const parsed = parseKnowledgeBundle(resigned(bundle, [ungraduated]));
    expect(!parsed.ok && parsed.error.message).toContain('has no graduated bench delta');
  });

  it('refuses a secret inside an entry even when the digest is recomputed', () => {
    const bundle = buildOk([graduated('ARCH-S-001')]);
    const leaky = { ...bundle.entries[0], content: `key ${AWS_EXAMPLE_KEY}` } as EngineeringMemoryEntry;
    const parsed = parseKnowledgeBundle(resigned(bundle, [leaky]));
    expect(!parsed.ok && parsed.error.message).toContain('entry ARCH-S-001 refused: the content matched a secret pattern');
    expect(!parsed.ok && parsed.error.message).not.toContain(AWS_EXAMPLE_KEY);
  });

  it('refuses a bundle that repeats an entry id', () => {
    const bundle = buildOk([graduated('ARCH-R-001')]);
    const parsed = parseKnowledgeBundle(resigned(bundle, [bundle.entries[0] as EngineeringMemoryEntry, bundle.entries[0] as EngineeringMemoryEntry]));
    expect(!parsed.ok && parsed.error.message).toContain('repeats the entry id ARCH-R-001');
  });

  it('refuses a file that is not a knowledge bundle', () => {
    expect(parseKnowledgeBundle({ schemaVersion: 1, entries: 'nope' }).ok).toBe(false);
  });
});

describe('importKnowledgeBundle', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'kit-import-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('adds the entries to the namespace, and an identical re-import leaves them unchanged', async () => {
    const bundle = buildOk([graduated('ARCH-I-001')]);
    const first = await importKnowledgeBundle(root, bundle, 'tooling');
    expect(first.ok && first.value).toEqual({ namespace: 'tooling', added: ['ARCH-I-001'], unchanged: [] });
    const second = await importKnowledgeBundle(root, bundle, 'tooling');
    expect(second.ok && second.value).toEqual({ namespace: 'tooling', added: [], unchanged: ['ARCH-I-001'] });
    const stored = await readNamespaceEntries(root, 'tooling');
    expect(stored.ok && stored.value.map((e) => e.id)).toEqual(['ARCH-I-001']);
  });

  it('never reaches the local engineering memory, so an import cannot become local policy', async () => {
    await importKnowledgeBundle(root, buildOk([graduated('ARCH-P-001')]), 'tooling');
    const local = await readEngineeringMemory(root);
    expect(local.ok && local.value).toEqual([]);
  });

  it('refuses a conflicting id with different content, and changes nothing', async () => {
    await importKnowledgeBundle(root, buildOk([graduated('ARCH-X-001')]), 'tooling');
    const before = await readFile(namespaceStorePath(root, 'tooling'), 'utf8');
    const changed = buildOk([graduated('ARCH-X-001', { content: 'A different claim.' })]);
    const res = await importKnowledgeBundle(root, changed, 'tooling');
    expect(!res.ok && res.error.message).toContain('ARCH-X-001');
    expect(await readFile(namespaceStorePath(root, 'tooling'), 'utf8')).toBe(before);
  });

  it('refuses a bundle that belongs to a different namespace', async () => {
    const res = await importKnowledgeBundle(root, buildOk([graduated('ARCH-M-001')], 'billing'), 'tooling');
    expect(!res.ok && res.error.message).toContain('belongs to namespace billing');
  });

  it('refuses an unsafe namespace name before touching any path', async () => {
    const res = await importKnowledgeBundle(root, buildOk([graduated('ARCH-U-001')], 'tooling'), '../escape');
    expect(res.ok).toBe(false);
    expect((await readNamespaceEntries(root, '../escape')).ok).toBe(false);
  });

  it('reports a corrupt namespace store as an error rather than throwing', async () => {
    const file = namespaceStorePath(root, 'tooling');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, '{ not json');
    const res = await readNamespaceEntries(root, 'tooling');
    expect(!res.ok && res.error.message).toContain('not valid JSON');
  });

  it('keeps a namespace independent of the local memory it was imported beside', async () => {
    expect((await writeEngineeringMemory(root, [entry('ARCH-LOCAL-001')])).ok).toBe(true);
    await importKnowledgeBundle(root, buildOk([graduated('ARCH-I-002')]), 'tooling');
    const local = await readEngineeringMemory(root);
    expect(local.ok && local.value.map((e) => e.id)).toEqual(['ARCH-LOCAL-001']);
  });
});
