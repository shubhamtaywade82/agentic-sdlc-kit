// packages/cli/src/commands/memory.test.ts
//
// CLI-layer tests for `kit memory` (M29): honest no-memory reporting,
// query search, --list, --domain filtering, and the --json surface.
// The persisted memory is seeded through the real MemoryStore
// (saveToDisk), so the tests exercise the exact on-disk contract the
// command reads (.ai-kit/state/memory.json).
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryStore, memoryFilePath } from '@agentic-sdlc-kit/core';
import type { MemoryEntry } from '@agentic-sdlc-kit/contracts';
import { describe, expect, it } from 'vitest';
import { memoryCommand } from './memory.js';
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

function entry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: 'MEM-001',
    type: 'semantic',
    domain: 'architecture',
    summary: 'Keep contracts package dependency-free',
    content: 'The contracts package must import nothing from sibling packages.',
    confidence: 0.8,
    provenance: ['FEATURE-001'],
    appliedCount: 2,
    successCount: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

async function seedMemory(root: string, entries: readonly MemoryEntry[]): Promise<void> {
  const store = new MemoryStore();
  for (const e of entries) store.put(e);
  await store.saveToDisk(root);
}

async function tmpRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-memory-'));
}

describe('kit memory', () => {
  it('shows usage with --help and exits 0', async () => {
    const ctx = makeCtx(['--help'], await tmpRoot());
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('Usage: kit memory [query]');
  });

  it('reports honestly when no memory has been accumulated yet', async () => {
    const ctx = makeCtx(['architecture'], await tmpRoot());
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('no memory entries found');
    expect(text).toContain('kit evolve');
  });

  it('reports the empty state as JSON with --json', async () => {
    const ctx = makeCtx(['--json'], await tmpRoot());
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(ctx.out.join('')) as { entries: unknown[]; message: string };
    expect(payload.entries).toEqual([]);
    expect(payload.message).toContain('no memory entries found');
  });

  it('names the resolved memory path, not the default, when the state root is relocated', async () => {
    const root = await tmpRoot();
    const stateDir = await tmpRoot();
    const previous = process.env.KIT_STATE_DIR;
    process.env.KIT_STATE_DIR = stateDir;
    try {
      const ctx = makeCtx(['architecture'], root);
      await memoryCommand.run(ctx);
      const text = ctx.out.join('');
      expect(text).toContain(memoryFilePath(root));
      expect(text).not.toContain(path.join('.ai-kit', 'state', 'memory.json'));
    } finally {
      if (previous === undefined) delete process.env.KIT_STATE_DIR;
      else process.env.KIT_STATE_DIR = previous;
    }
  });

  it('finds memory entries by query text', async () => {
    const root = await tmpRoot();
    await seedMemory(root, [entry()]);
    const ctx = makeCtx(['contracts'], root);
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('Found 1 memory entries');
    expect(text).toContain('MEM-001');
    expect(text).toContain('[SEMANTIC]');
  });

  it('says so when a query matches nothing', async () => {
    const root = await tmpRoot();
    await seedMemory(root, [entry()]);
    const ctx = makeCtx(['kubernetes'], root);
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('No matching engineering memories found');
  });

  it('lists all entries with --list', async () => {
    const root = await tmpRoot();
    await seedMemory(root, [
      entry(),
      entry({ id: 'MEM-002', type: 'procedural', domain: 'tdd', summary: 'Red before Green' }),
    ]);
    const ctx = makeCtx(['--list'], root);
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('MEM-001');
    expect(text).toContain('MEM-002');
  });

  it('filters --list output by --domain', async () => {
    const root = await tmpRoot();
    await seedMemory(root, [
      entry(),
      entry({ id: 'MEM-002', domain: 'tdd', summary: 'Red before Green' }),
    ]);
    const ctx = makeCtx(['--list', '--domain', 'tdd'], root);
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).not.toContain('MEM-001');
    expect(text).toContain('MEM-002');
  });

  it('emits machine-readable entries with --json', async () => {
    const root = await tmpRoot();
    await seedMemory(root, [entry()]);
    const ctx = makeCtx(['--json', '--list'], root);
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const entries = JSON.parse(ctx.out.join('')) as Array<{ id: string; domain: string }>;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe('MEM-001');
    expect(entries[0]?.domain).toBe('architecture');
  });

  it('fails loudly on a corrupt memory file instead of reporting it as empty', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-memory-corrupt-'));
    const file = path.join(root, '.ai-kit', 'state', 'memory.json');
    await fs.mkdir(path.dirname(file), { recursive: true });
    const corrupt = '{ "schemaVersion": 1, "entries": [';
    await fs.writeFile(file, corrupt, 'utf8');
    const ctx = makeCtx([], root);
    const result = await memoryCommand.run(ctx);
    expect(result.exitCode).toBe(1);
    expect(ctx.err.join('')).toContain(file);
    expect(ctx.out.join('')).not.toContain('no memory entries found');
    expect(await fs.readFile(file, 'utf8')).toBe(corrupt);
  });
});
