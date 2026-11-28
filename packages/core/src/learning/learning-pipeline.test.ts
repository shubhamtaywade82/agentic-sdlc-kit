// Learning (roadmap Phase 6): privacy-safe events, candidate thresholds and expiry, the canonical
// engineering memory file, and the legacy migration mapping.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LearningEventSchema, type LearningEvent, type MemoryEntry } from '@agentic-sdlc-kit/contracts';
import { appendLearningEvent, learningEventsPath, readLearningEvents } from './learning-events.js';
import { distillCandidates, expiredCandidates, CANDIDATE_TTL_DAYS, MIN_RECURRING_RUNS } from './candidates.js';
import { readEngineeringMemory, writeEngineeringMemory } from './engineering-store.js';
import { migrateMemoryEntries } from './memory-migration.js';

const env = (): NodeJS.ProcessEnv => ({});
let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-learning-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const event = (runId: string, ruleIds: string[] = []): LearningEvent => ({
  schemaVersion: 1,
  id: `ev-${runId}`,
  occurredAt: '2026-11-28T10:00:00.000Z',
  runId,
  taskType: 'feature',
  outcome: 'failed',
  stacks: ['node-typescript'],
  affectedFiles: ['packages/core/src/a.ts'],
  ruleViolations: ruleIds.map((ruleId) => ({ ruleId, path: 'packages/core/src/a.ts' })),
  verification: { passed: 3, failed: 1, skipped: 0 },
  durationMs: 1200,
});

describe('learning event contract', () => {
  it('accepts a privacy-safe event', () => {
    expect(LearningEventSchema.safeParse(event('run-1')).success).toBe(true);
  });

  it.each(['prompt', 'message', 'logLine', 'diff', 'note'])('refuses a free-text field named %s', (field) => {
    expect(LearningEventSchema.safeParse({ ...event('run-1'), [field]: 'secret text' }).success).toBe(false);
  });

  it('refuses an absolute path and a traversal path', () => {
    expect(LearningEventSchema.safeParse({ ...event('run-1'), affectedFiles: ['/etc/passwd'] }).success).toBe(false);
    expect(LearningEventSchema.safeParse({ ...event('run-1'), affectedFiles: ['../x.ts'] }).success).toBe(false);
  });
});

describe('the event store', () => {
  it('appends and reads events in order', async () => {
    expect((await appendLearningEvent(root, event('run-1'), env())).ok).toBe(true);
    expect((await appendLearningEvent(root, event('run-2'), env())).ok).toBe(true);
    const read = await readLearningEvents(root, env());
    expect(read.ok && read.value.map((e) => e.runId)).toEqual(['run-1', 'run-2']);
  });

  it('refuses an invalid event without writing anything', async () => {
    const res = await appendLearningEvent(root, { ...event('run-1'), prompt: 'x' }, env());
    expect(res.ok).toBe(false);
    expect((await readLearningEvents(root, env())).ok && (await readLearningEvents(root, env()))).toEqual({ ok: true, value: [] });
  });

  it('a corrupt line is an error, never silently skipped', async () => {
    await appendLearningEvent(root, event('run-1'), env());
    await writeFile(learningEventsPath(root, env()), '{"not": "an event"}\n', { flag: 'a' });
    expect((await readLearningEvents(root, env())).ok).toBe(false);
  });
});

describe('candidates', () => {
  it('proposes a candidate only once a rule recurs across the minimum number of distinct runs', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');
    const few = Array.from({ length: MIN_RECURRING_RUNS - 1 }, (_, i) => event(`r${i}`, ['ARCH-CORE-001']));
    expect(distillCandidates(few, now)).toEqual([]);
    const many = Array.from({ length: MIN_RECURRING_RUNS }, (_, i) => event(`r${i}`, ['ARCH-CORE-001']));
    const out = distillCandidates(many, now);
    expect(out).toHaveLength(1);
    expect(out[0]?.tags).toContain('status:proposed');
  });

  it('repeated violations inside one run count once', () => {
    const repeated = Array.from({ length: 10 }, () => event('same-run', ['ARCH-CORE-001']));
    expect(distillCandidates(repeated, new Date())).toEqual([]);
  });

  it('a candidate expires after the TTL unless it was reviewed; expiry marks, it does not delete', () => {
    const created = new Date('2026-11-01T00:00:00.000Z');
    const many = Array.from({ length: MIN_RECURRING_RUNS }, (_, i) => event(`r${i}`, ['ARCH-CORE-001']));
    const [candidate] = distillCandidates(many, created);
    expect(candidate).toBeDefined();
    const later = new Date(created.getTime() + (CANDIDATE_TTL_DAYS + 1) * 24 * 3600 * 1000);
    expect(expiredCandidates([candidate!], later)).toHaveLength(1);
    expect(expiredCandidates([{ ...candidate!, tags: [...candidate!.tags, 'reviewed'] }], later)).toEqual([]);
  });
});

describe('the canonical engineering memory file', () => {
  it('round-trips validated entries', async () => {
    const [entry] = distillCandidates(
      Array.from({ length: MIN_RECURRING_RUNS }, (_, i) => event(`r${i}`, ['ARCH-CORE-001'])),
      new Date('2026-11-28T00:00:00.000Z'),
    );
    expect((await writeEngineeringMemory(root, [entry!], env())).ok).toBe(true);
    expect(await readEngineeringMemory(root, env())).toEqual({ ok: true, value: [entry] });
  });

  it('refuses to write an invalid entry', async () => {
    expect((await writeEngineeringMemory(root, [{ id: 'x' } as never], env())).ok).toBe(false);
  });
});

describe('the migration from the legacy MemoryEntry (ADR-0025)', () => {
  const legacy: MemoryEntry = {
    id: 'mem-1', type: 'semantic', domain: 'billing', summary: 'Use the service object',
    content: 'Controllers delegate to services.', confidence: 0.8, provenance: ['run-9'],
    appliedCount: 4, successCount: 3, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-02T00:00:00.000Z',
  } as MemoryEntry;

  it('maps each field to its canonical place, and carries the use counters', () => {
    const { entries, lossy } = migrateMemoryEntries([legacy]);
    expect(entries[0]).toMatchObject({
      id: 'mem-1', level: 'semantic', scope: 'project', title: 'Use the service object',
      tags: ['domain:billing', 'provenance:run-9'], usage: { appliedCount: 4, successCount: 3 },
    });
    expect(lossy).toHaveLength(1);
  });

  it('never turns a provenance string into an episode id', () => {
    const { entries } = migrateMemoryEntries([legacy]);
    expect(entries[0]?.source.episodeIds).toEqual([]);
  });
});
