// The stored graduation path (issue #47, ADR-0030): a delta is applied to the stored entry and the
// transition is journaled, or it is refused before anything is written.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BenchDeltaSchema,
  EngineeringMemoryEntrySchema,
  type BenchDelta,
  type EngineeringMemoryEntry,
} from '@agentic-sdlc-kit/contracts';
import { DEFAULT_GRADUATION_POLICY } from './graduation.js';
import { readEngineeringMemory, writeEngineeringMemory } from './engineering-store.js';
import { MEMORY_JOURNAL_CHAIN, applyDeltaToMemory, retireExpiredCandidates } from './graduation-store.js';
import { readJournal, verifyJournal } from '../workflows/journal.js';

const deltaOf = (successDelta: number): BenchDelta =>
  BenchDeltaSchema.parse({
    suiteName: 'tooling-suite',
    suiteVersion: '1.0.0',
    split: 'holdout',
    baselineSuccessRate: 0.5,
    candidateSuccessRate: 0.5 + successDelta,
    successDelta,
    successDeltaLowerBound: successDelta - 0.05,
    successDeltaUpperBound: successDelta + 0.05,
    costDeltaPct: 1,
    holdoutRuns: 12,
    reportDigest: 'b'.repeat(64),
    evaluatedAt: '2026-12-06T00:00:00.000Z',
  });

const entry = (id: string, lifecycle?: unknown): EngineeringMemoryEntry =>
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
    ...(lifecycle === undefined ? {} : { lifecycle }),
  });

describe('applyDeltaToMemory', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'kit-graduate-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const seed = async (entries: EngineeringMemoryEntry[]): Promise<void> => {
    const written = await writeEngineeringMemory(root, entries);
    if (!written.ok) throw new Error(written.error.message);
  };
  const stored = async (id: string): Promise<EngineeringMemoryEntry | undefined> => {
    const read = await readEngineeringMemory(root);
    if (!read.ok) throw new Error(read.error.message);
    return read.value.find((e) => e.id === id);
  };

  it('graduates a candidate whose delta clears the policy, and journals the transition', async () => {
    await seed([entry('ARCH-A-001')]);
    const res = await applyDeltaToMemory(root, 'ARCH-A-001', deltaOf(0.2), DEFAULT_GRADUATION_POLICY);
    expect(res.ok && res.value.transition).toEqual({ from: 'candidate', to: 'graduated', reason: 'graduated' });
    expect((await stored('ARCH-A-001'))?.lifecycle?.state).toBe('graduated');

    const journal = await readJournal(root, MEMORY_JOURNAL_CHAIN);
    if (!journal.ok) throw new Error(journal.error.message);
    expect(journal.value).toHaveLength(1);
    expect(journal.value[0]?.kind).toBe('memory.graduation');
    expect(journal.value[0]?.payload).toMatchObject({ entryId: 'ARCH-A-001', to: 'graduated' });
    expect((await verifyJournal(root, MEMORY_JOURNAL_CHAIN)).ok).toBe(true);
  });

  it('keeps a candidate below the minimum delta as a candidate, recording the evaluation', async () => {
    await seed([entry('ARCH-B-001')]);
    const res = await applyDeltaToMemory(root, 'ARCH-B-001', deltaOf(-0.1), DEFAULT_GRADUATION_POLICY);
    expect(res.ok && res.value.transition.reason).toBe('delta_below_minimum');
    const after = await stored('ARCH-B-001');
    expect(after?.lifecycle?.state).toBe('candidate');
    expect(after?.lifecycle?.delta?.successDelta).toBe(-0.1);
  });

  it('moves a graduated rule to suspect, then retires it on the second consecutive regression', async () => {
    await seed([entry('ARCH-R-001', { state: 'graduated', consecutiveRegressions: 0, delta: deltaOf(0.2) })]);
    const first = await applyDeltaToMemory(root, 'ARCH-R-001', deltaOf(-0.1), DEFAULT_GRADUATION_POLICY);
    expect(first.ok && first.value.transition.to).toBe('suspect');
    const second = await applyDeltaToMemory(root, 'ARCH-R-001', deltaOf(-0.1), DEFAULT_GRADUATION_POLICY);
    expect(second.ok && second.value.transition.reason).toBe('retired_after_regressions');
    expect((await stored('ARCH-R-001'))?.lifecycle?.state).toBe('retired');

    const journal = await readJournal(root, MEMORY_JOURNAL_CHAIN);
    expect(journal.ok && journal.value.length).toBe(2);
  });

  it('refuses a retired entry before anything is written or journaled', async () => {
    const retired = { state: 'retired', consecutiveRegressions: 2, delta: deltaOf(-0.1) };
    await seed([entry('ARCH-T-001', retired)]);
    const res = await applyDeltaToMemory(root, 'ARCH-T-001', deltaOf(0.3), DEFAULT_GRADUATION_POLICY);
    expect(res.ok).toBe(false);
    expect((await stored('ARCH-T-001'))?.lifecycle).toEqual(retired);
    expect((await readJournal(root, MEMORY_JOURNAL_CHAIN)).ok).toBe(false);
  });

  it('refuses an unknown entry id', async () => {
    await seed([entry('ARCH-A-001')]);
    const res = await applyDeltaToMemory(root, 'NOPE-001', deltaOf(0.2), DEFAULT_GRADUATION_POLICY);
    expect(!res.ok && res.error.message).toContain('no engineering memory entry has that id');
  });

  it('reports an unjournaled transition instead of a silent success', async () => {
    await seed([entry('ARCH-J-001')]);
    // A file where the journal directory must be makes the append fail after the store is written.
    await writeFile(path.join(root, '.ai-kit', 'journal'), 'blocked');
    const res = await applyDeltaToMemory(root, 'ARCH-J-001', deltaOf(0.2), DEFAULT_GRADUATION_POLICY);
    expect(!res.ok && res.error.message).toContain('not journaled');
    expect((await stored('ARCH-J-001'))?.lifecycle?.state).toBe('graduated');
  });
});

describe('retireExpiredCandidates', () => {
  const NOW = new Date('2026-12-06T00:00:00.000Z');
  const PAST = '2026-12-01T00:00:00.000Z';
  const FUTURE = '2027-01-01T00:00:00.000Z';
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'kit-expire-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const aged = (id: string, expiresAt: string, tags: string[]): EngineeringMemoryEntry =>
    EngineeringMemoryEntrySchema.parse({
      schemaVersion: 1,
      id,
      level: 'semantic',
      scope: 'project',
      scopeId: 'project',
      title: `${id} title`,
      content: 'A recurring violation.',
      source: { episodeIds: [], derivation: 'automatic' },
      confidence: 0.6,
      createdAt: '2026-11-01T00:00:00.000Z',
      expiresAt,
      tags,
    });

  const seed = async (entries: EngineeringMemoryEntry[]): Promise<void> => {
    const written = await writeEngineeringMemory(root, entries);
    if (!written.ok) throw new Error(written.error.message);
  };
  const stored = async (id: string): Promise<EngineeringMemoryEntry | undefined> => {
    const read = await readEngineeringMemory(root);
    if (!read.ok) throw new Error(read.error.message);
    return read.value.find((e) => e.id === id);
  };

  it('retires an unreviewed candidate past its TTL without a delta, and journals the reason', async () => {
    await seed([aged('ARCH-E-001', PAST, ['candidate'])]);
    const res = await retireExpiredCandidates(root, NOW);
    expect(res.ok && res.value).toEqual(['ARCH-E-001']);
    expect((await stored('ARCH-E-001'))?.lifecycle?.state).toBe('retired');
    const journal = await readJournal(root, MEMORY_JOURNAL_CHAIN);
    expect(journal.ok && journal.value[0]?.payload).toMatchObject({
      entryId: 'ARCH-E-001',
      to: 'retired',
      reason: 'expired_unevaluated',
    });
  });

  it('leaves a manually written entry alone even when its staleness horizon has passed', async () => {
    await seed([aged('ARCH-M-001', PAST, [])]);
    const res = await retireExpiredCandidates(root, NOW);
    expect(res.ok && res.value).toEqual([]);
    expect((await stored('ARCH-M-001'))?.lifecycle).toBeUndefined();
  });

  it('leaves a reviewed candidate and an unexpired candidate alone', async () => {
    await seed([aged('ARCH-R-001', PAST, ['candidate', 'reviewed']), aged('ARCH-F-001', FUTURE, ['candidate'])]);
    const res = await retireExpiredCandidates(root, NOW);
    expect(res.ok && res.value).toEqual([]);
    expect((await stored('ARCH-F-001'))?.lifecycle).toBeUndefined();
  });
});
