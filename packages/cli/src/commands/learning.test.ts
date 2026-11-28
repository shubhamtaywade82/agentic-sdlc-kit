// kit learning: record from a file, propose candidates, status, and a non-destructive migration.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

  it('an unknown subcommand is a usage error', async () => {
    expect((await learningCommand.run(ctx(['frobnicate'], root))).exitCode).toBe(2);
  });
});
