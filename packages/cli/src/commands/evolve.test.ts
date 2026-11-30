// packages/cli/src/commands/evolve.test.ts
//
// CLI-layer tests for `kit evolve` (M31-M33): honest no-experience
// reporting (exit 1), the full no-benchmark pipeline over seeded
// experiences (distill → hypothesize → not-run verdicts → withheld
// metrics), --dry-run, and the --json surface.
//
// Seeded experiences use the real on-disk contract the command reads
// (.ai-kit/state/experiences.json); recurring failures on one stack
// produce one distilled lesson and one hypothesis whose Evolution Lab
// benchmark reports notImplemented — surfaced as verdict 'not-run',
// never as completed work (ADR-0018).
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExperienceRecord } from '@agentic-sdlc-kit/contracts';
import { describe, expect, it } from 'vitest';
import { evolveCommand } from './evolve.js';
import type { CommandContext } from './types.js';

const makeCtx = (
  argv: string[],
  cwd: string,
): CommandContext & { out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  return {
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
    out,
    err,
  };
};

function failureRecord(id: string): ExperienceRecord {
  return {
    id,
    workflowId: 'feature',
    featureId: 'FEATURE-001',
    stack: 'node-typescript',
    outcome: 'failure',
    phases: [
      { name: 'specification', status: 'passed', durationMs: 100 },
      { name: 'implementation', status: 'failed', durationMs: 500 },
      { name: 'verification', status: 'passed', durationMs: 200 },
    ],
    failureSummary: 'TASK-001: AssertionError: expected marker to exist',
    timestamp: '2026-01-01T00:00:00.000Z',
  };
}

async function seedExperiences(root: string, records: readonly ExperienceRecord[]): Promise<void> {
  const target = path.join(root, '.ai-kit', 'state', 'experiences.json');
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, JSON.stringify({ schemaVersion: 1, records }, null, 2) + '\n', 'utf8');
}

async function tmpRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-evolve-'));
}

describe('kit evolve', () => {
  it('shows usage with --help and exits 0', async () => {
    const ctx = makeCtx(['--help'], await tmpRoot());
    const result = await evolveCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('Usage: kit evolve [--dry-run] [--json]');
  });

  it('fails honestly (exit 1) when no experiences have been accumulated', async () => {
    const ctx = makeCtx([], await tmpRoot());
    const result = await evolveCommand.run(ctx);
    expect(result.exitCode).toBe(1);
    expect(result.message).toBe('no experiences to distill');
    const text = ctx.out.join('');
    expect(text).toContain('no experience records found');
    expect(text).toContain('kit feature');
  });

  it('reports the no-experience state as JSON with --json', async () => {
    const ctx = makeCtx(['--json'], await tmpRoot());
    const result = await evolveCommand.run(ctx);
    expect(result.exitCode).toBe(1);
    const payload = JSON.parse(ctx.out.join('')) as { error: string };
    expect(payload.error).toBe('no-experiences');
  });

  it('distills lessons from recurring failures and reports the lab honestly as NOT RUN', async () => {
    const root = await tmpRoot();
    // Three independent failures on the same stack and phase → one
    // distilled lesson with confidence 0.8 (>= 0.7) → one hypothesis.
    await seedExperiences(root, [
      failureRecord('EXP-001'),
      failureRecord('EXP-002'),
      failureRecord('EXP-003'),
    ]);
    const ctx = makeCtx([], root);
    const result = await evolveCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('Experiences Loaded: 3');
    expect(text).toContain('Distilled Lessons:  1');
    expect(text).toContain('Hypotheses:         1');
    expect(text).toContain('Evolution Lab:      NOT RUN (benchmark environment unavailable)');
    expect(text).toContain('Metrics:            withheld (no executed benchmarks)');
  });

  it('emits the machine-readable report with --json', async () => {
    const root = await tmpRoot();
    await seedExperiences(root, [
      failureRecord('EXP-001'),
      failureRecord('EXP-002'),
      failureRecord('EXP-003'),
    ]);
    const ctx = makeCtx(['--json', '--dry-run'], root);
    const result = await evolveCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(ctx.out.join('')) as {
      experiencesLoaded: number;
      distilledLessons: number;
      hypothesesGenerated: number;
      benchmarksExecuted: number;
      benchmarksNotRun: number;
      metrics: null | Record<string, unknown>;
    };
    expect(payload.experiencesLoaded).toBe(3);
    expect(payload.distilledLessons).toBe(1);
    expect(payload.hypothesesGenerated).toBe(1);
    expect(payload.benchmarksExecuted).toBe(0);
    expect(payload.benchmarksNotRun).toBe(1);
    expect(payload.metrics).toBeNull();
  });

  it('persists distilled lessons to .ai-kit/state/memory.json', async () => {
    const root = await tmpRoot();
    await seedExperiences(root, [
      failureRecord('EXP-001'),
      failureRecord('EXP-002'),
      failureRecord('EXP-003'),
    ]);
    const result = await evolveCommand.run(makeCtx(['--dry-run'], root));
    expect(result.exitCode).toBe(0);
    const memoryFile = path.join(root, '.ai-kit', 'state', 'memory.json');
    const stored = JSON.parse(await fs.readFile(memoryFile, 'utf8')) as {
      entries: Array<{ id: string; type: string; domain: string }>;
    };
    expect(stored.entries).toHaveLength(1);
    expect(stored.entries[0]?.type).toBe('semantic');
    expect(stored.entries[0]?.domain).toBe('node-typescript');
  });
});
