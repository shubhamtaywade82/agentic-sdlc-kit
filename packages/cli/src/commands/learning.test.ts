// kit learning: record from a file, propose candidates, status, a non-destructive migration, and graduation.
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BENCH_SCHEMA_VERSION, EngineeringMemoryEntrySchema, type BenchReport } from '@agentic-sdlc-kit/contracts';
import { readEngineeringMemory, writeEngineeringMemory } from '@agentic-sdlc-kit/core';
import { learningCommand } from './learning.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

const event = (runId: string) => ({
  schemaVersion: 1,
  id: `ev-${runId}`,
  occurredAt: '2026-11-28T10:00:00.000Z',
  runId,
  taskType: 'feature',
  outcome: 'failed',
  stacks: ['node-typescript'],
  affectedFiles: ['packages/core/src/a.ts'],
  ruleViolations: [{ ruleId: 'ARCH-CORE-001', path: 'packages/core/src/a.ts' }],
  verification: { passed: 1, failed: 1, skipped: 0 },
  durationMs: 10,
});

// Every file and directory under dir, fingerprinted by size, mtime and content hash.
// A create, rewrite, rename or delete anywhere under dir changes the result.
async function snapshotTree(dir: string, base = dir): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(base, abs);
    if (entry.isDirectory()) {
      out[`${rel}/`] = 'dir';
      Object.assign(out, await snapshotTree(abs, base));
    } else {
      const stat = await fs.stat(abs);
      const hash = createHash('sha256').update(await fs.readFile(abs)).digest('hex');
      out[rel] = `${stat.size}:${stat.mtimeMs}:${hash}`;
    }
  }
  return out;
}

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-learning-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function recordRun(runId: string): Promise<void> {
  const file = path.join(root, `${runId}.json`);
  await fs.writeFile(file, JSON.stringify(event(runId)));
  expect((await learningCommand.run(ctx(['record', '--file', file], root))).exitCode).toBe(0);
}

const summary = (successes: number, agentFailures: number) => ({
  runs: successes + agentFailures,
  successes,
  agentFailures,
  infraErrors: 0,
  successRate: successes / (successes + agentFailures),
  interval95: null,
  medianDurationMs: 1000,
});

const benchReport = (successes: number, agentFailures: number, version = '1.0.0'): BenchReport => ({
  schemaVersion: BENCH_SCHEMA_VERSION,
  suite: { name: 'tooling', version },
  generatedAt: '2026-12-06T00:00:00.000Z',
  runs: [],
  tune: { runs: 0, successes: 0, agentFailures: 0, infraErrors: 0, successRate: null, interval95: null, medianDurationMs: null },
  holdout: summary(successes, agentFailures),
});

async function writeReport(name: string, report: BenchReport): Promise<string> {
  const file = path.join(root, `${name}.json`);
  await fs.writeFile(file, JSON.stringify(report));
  return file;
}

async function seedCandidate(id: string): Promise<void> {
  const entry = EngineeringMemoryEntrySchema.parse({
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
  });
  expect((await writeEngineeringMemory(root, [entry])).ok).toBe(true);
}

describe('kit learning', () => {
  it('record refuses an event with free text and writes nothing', async () => {
    const file = path.join(root, 'bad.json');
    await fs.writeFile(file, JSON.stringify({ ...event('r'), prompt: 'the user said' }));
    const c = ctx(['record', '--file', file], root);
    expect((await learningCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('validation');
  });

  it('propose adds candidates only after the recurrence threshold, and status counts them', async () => {
    await recordRun('run-1');
    await recordRun('run-2');
    const early = ctx(['propose'], root);
    await learningCommand.run(early);
    expect(early.out.join('')).toContain('candidates added: 0');
    await recordRun('run-3');
    const p = ctx(['propose'], root);
    await learningCommand.run(p);
    expect(p.out.join('')).toContain('candidates added: 1');
    const s = ctx(['status'], root);
    await learningCommand.run(s);
    expect(s.out.join('')).toContain('events: 3');
    expect(s.out.join('')).toContain('candidates: 1');
  });

  it('a second propose adds nothing and does not extend a candidate’s expiry', async () => {
    for (const r of ['run-1', 'run-2', 'run-3']) await recordRun(r);
    await learningCommand.run(ctx(['propose'], root));
    const file = path.join(root, '.ai-kit', 'state', 'engineering-memory.json');
    const first = await fs.readFile(file, 'utf8');
    const again = ctx(['propose'], root);
    await learningCommand.run(again);
    expect(again.out.join('')).toContain('candidates added: 0');
    expect(await fs.readFile(file, 'utf8')).toBe(first);
  });

  it('migrate-memory copies legacy entries, keeps the original file, and is idempotent', async () => {
    const legacyDir = path.join(root, '.ai-kit', 'state');
    await fs.mkdir(legacyDir, { recursive: true });
    const legacy = path.join(legacyDir, 'memory.json');
    const original = JSON.stringify({
      schemaVersion: 1,
      entries: [{
        id: 'mem-1', type: 'semantic', domain: 'billing', summary: 's', content: 'c', confidence: 0.7,
        provenance: ['run-9'], appliedCount: 2, successCount: 1, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z',
      }],
    });
    await fs.writeFile(legacy, original);
    const first = ctx(['migrate-memory'], root);
    expect((await learningCommand.run(first)).exitCode).toBe(0);
    expect(first.out.join('')).toContain('migrated 1 of 1');
    expect(first.out.join('')).toContain('lossy:');
    expect(await fs.readFile(legacy, 'utf8')).toBe(original);
    const second = ctx(['migrate-memory'], root);
    await learningCommand.run(second);
    expect(second.out.join('')).toContain('migrated 0 of 1');
  });

  it('migrate-memory reads the legacy file under .ai-kit even when the state root is relocated', async () => {
    const legacyDir = path.join(root, '.ai-kit', 'state');
    await fs.mkdir(legacyDir, { recursive: true });
    await fs.writeFile(
      path.join(legacyDir, 'memory.json'),
      JSON.stringify({
        schemaVersion: 1,
        entries: [{
          id: 'mem-reloc', type: 'semantic', domain: 'billing', summary: 's', content: 'c', confidence: 0.7,
          provenance: ['run-9'], appliedCount: 2, successCount: 1, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z',
        }],
      }),
    );
    const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-relocated-state-'));
    const previous = process.env.KIT_STATE_DIR;
    process.env.KIT_STATE_DIR = stateDir;
    try {
      const run = ctx(['migrate-memory'], root);
      expect((await learningCommand.run(run)).exitCode).toBe(0);
      expect(run.out.join('')).toContain('migrated 1 of 1');
      expect(run.out.join('')).not.toContain('no legacy memory to migrate');
    } finally {
      if (previous === undefined) delete process.env.KIT_STATE_DIR;
      else process.env.KIT_STATE_DIR = previous;
    }
  });

  it('migrate-memory --dry-run makes zero filesystem mutations and previews destination and lossy fields', async () => {
    const legacyDir = path.join(root, '.ai-kit', 'state');
    await fs.mkdir(legacyDir, { recursive: true });
    await fs.writeFile(path.join(legacyDir, 'memory.json'), JSON.stringify({
      schemaVersion: 1,
      entries: [{
        id: 'mem-1', type: 'semantic', domain: 'billing', summary: 's', content: 'c', confidence: 0.7,
        provenance: ['run-9'], appliedCount: 2, successCount: 1, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z',
      }],
    }));
    const before = await snapshotTree(root);
    const preview = ctx(['migrate-memory', '--dry-run'], root);
    expect((await learningCommand.run(preview)).exitCode).toBe(0);
    expect(await snapshotTree(root)).toEqual(before);
    const text = preview.out.join('');
    expect(text).toContain('dry run');
    expect(text).toContain('no files were written');
    expect(text).toContain(path.join(root, '.ai-kit', 'state', 'engineering-memory.json'));
    expect(text).toContain('mem-1');
    expect(text).toContain('lossy:');
  });

  it('migrate-memory refuses a corrupt legacy file, names it, and writes nothing', async () => {
    const legacyDir = path.join(root, '.ai-kit', 'state');
    await fs.mkdir(legacyDir, { recursive: true });
    const legacy = path.join(legacyDir, 'memory.json');
    await fs.writeFile(legacy, '{"schemaVersion":1,"entries":[', 'utf8');
    const before = await snapshotTree(root);
    const run = ctx(['migrate-memory'], root);
    expect((await learningCommand.run(run)).exitCode).toBe(1);
    expect(run.err.join('')).toContain(legacy);
    expect(await snapshotTree(root)).toEqual(before);
  });

  it('migrate-memory rejects a legacy file whose entries are not an array, naming the file', async () => {
    const legacyDir = path.join(root, '.ai-kit', 'state');
    await fs.mkdir(legacyDir, { recursive: true });
    const legacy = path.join(legacyDir, 'memory.json');
    await fs.writeFile(legacy, JSON.stringify({ schemaVersion: 1, entries: 'not-an-array' }), 'utf8');
    const before = await snapshotTree(root);
    const run = ctx(['migrate-memory'], root);
    expect((await learningCommand.run(run)).exitCode).toBe(1);
    expect(run.err.join('')).toContain(legacy);
    expect(run.out.join('')).not.toContain('migrated');
    expect(await snapshotTree(root)).toEqual(before);
  });

  it('propose retires a candidate past its TTL and reports it', async () => {
    const stale = EngineeringMemoryEntrySchema.parse({
      schemaVersion: 1,
      id: 'ARCH-P-001',
      level: 'semantic',
      scope: 'project',
      scopeId: 'project',
      title: 'ARCH-P-001 title',
      content: 'A recurring violation.',
      source: { episodeIds: [], derivation: 'automatic' },
      confidence: 0.6,
      createdAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2026-02-01T00:00:00.000Z',
      tags: ['candidate'],
    });
    expect((await writeEngineeringMemory(root, [stale])).ok).toBe(true);
    const c = ctx(['propose'], root);
    expect((await learningCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('retired after their TTL without evidence: 1');
    const stored = await readEngineeringMemory(root);
    expect(stored.ok && stored.value[0]?.lifecycle?.state).toBe('retired');
  });

  it('an unknown subcommand is a usage error', async () => {
    expect((await learningCommand.run(ctx(['frobnicate'], root))).exitCode).toBe(2);
  });
});

describe('kit learning graduate', () => {
  it('applies the hold-out delta of two reports to a candidate, and stores the lifecycle', async () => {
    await seedCandidate('ARCH-G-001');
    const base = await writeReport('baseline', benchReport(100, 100));
    const cand = await writeReport('candidate', benchReport(140, 60));
    const c = ctx(['graduate', '--entry', 'ARCH-G-001', '--baseline', base, '--candidate', cand], root);
    expect((await learningCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toContain('ARCH-G-001: candidate -> graduated (graduated)');
    const stored = await readEngineeringMemory(root);
    expect(stored.ok && stored.value[0]?.lifecycle?.state).toBe('graduated');
  });

  it('refuses a comparison with too few hold-out runs, and changes nothing', async () => {
    await seedCandidate('ARCH-G-002');
    const base = await writeReport('baseline', benchReport(4, 6));
    const cand = await writeReport('candidate', benchReport(2, 1));
    const c = ctx(['graduate', '--entry', 'ARCH-G-002', '--baseline', base, '--candidate', cand], root);
    expect((await learningCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('too_few_holdout_runs');
    const stored = await readEngineeringMemory(root);
    expect(stored.ok && stored.value[0]?.lifecycle).toBeUndefined();
  });

  it('refuses 50 hold-out runs per side under the 100-run default, and changes nothing', async () => {
    await seedCandidate('ARCH-G-005');
    const base = await writeReport('baseline', benchReport(30, 20));
    const cand = await writeReport('candidate', benchReport(40, 10));
    const c = ctx(['graduate', '--entry', 'ARCH-G-005', '--baseline', base, '--candidate', cand], root);
    expect((await learningCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('too_few_holdout_runs');
    const stored = await readEngineeringMemory(root);
    expect(stored.ok && stored.value[0]?.lifecycle).toBeUndefined();
  });

  it('refuses reports of different suite versions', async () => {
    await seedCandidate('ARCH-G-003');
    const base = await writeReport('baseline', benchReport(4, 6, '1.0.0'));
    const cand = await writeReport('candidate', benchReport(8, 2, '2.0.0'));
    const c = ctx(['graduate', '--entry', 'ARCH-G-003', '--baseline', base, '--candidate', cand], root);
    expect((await learningCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('suite_mismatch');
  });

  it('rejects a file that is not a bench report', async () => {
    await seedCandidate('ARCH-G-004');
    const bogus = path.join(root, 'bogus.json');
    await fs.writeFile(bogus, '{"hello":1}');
    const cand = await writeReport('candidate', benchReport(8, 2));
    const c = ctx(['graduate', '--entry', 'ARCH-G-004', '--baseline', bogus, '--candidate', cand], root);
    expect((await learningCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('is not a bench report');
  });

  it('needs an entry and both reports', async () => {
    expect((await learningCommand.run(ctx(['graduate', '--entry', 'X'], root))).exitCode).toBe(2);
  });
});
