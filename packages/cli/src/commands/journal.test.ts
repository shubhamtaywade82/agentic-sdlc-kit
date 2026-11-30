// packages/cli/src/commands/journal.test.ts
//
// CLI-layer tests for `kit journal` argument handling and output
// formatting (the chain-integration paths — read/verify/tamper on a
// driven feature run — are covered in next.test.ts). This file covers
// --help, the missing-identifier validation, empty journals, --limit
// truncation, and the --verify --json machine surface.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { appendJournalEvent } from '@agentic-sdlc-kit/core';
import { journalCommand } from './journal.js';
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

async function tmpRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-cli-journal-'));
}

async function seedEvents(root: string, featureId: string, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    const res = await appendJournalEvent(root, {
      featureId,
      kind: 'workflow.started',
      actor: { kind: 'kit' },
      payload: { attempt: i },
    });
    expect(res.ok).toBe(true);
  }
}

describe('kit journal (argument handling)', () => {
  it('shows usage with --help and exits 0', async () => {
    const ctx = makeCtx(['--help'], await tmpRoot());
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('Usage: kit journal <feature-id>');
  });

  it('fails (exit 1) when the feature identifier is missing', async () => {
    const ctx = makeCtx([], await tmpRoot());
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(1);
    expect(ctx.err.join('')).toContain('missing required feature identifier');
  });
});

describe('kit journal (reading)', () => {
  it('lists seeded events in human form', async () => {
    const root = await tmpRoot();
    await seedEvents(root, 'FEATURE-001', 2);
    const ctx = makeCtx(['FEATURE-001'], root);
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('[0]');
    expect(text).toContain('[1]');
    expect(text).toContain('workflow.started');
  });

  it('emits machine-readable events with --json', async () => {
    const root = await tmpRoot();
    await seedEvents(root, 'FEATURE-001', 2);
    const ctx = makeCtx(['FEATURE-001', '--json'], root);
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const events = JSON.parse(ctx.out.join('')) as Array<{ seq: number; kind: string }>;
    expect(events).toHaveLength(2);
    expect(events[0]?.seq).toBe(0);
    expect(events[1]?.kind).toBe('workflow.started');
  });

  it('hides earlier events with --limit N', async () => {
    const root = await tmpRoot();
    await seedEvents(root, 'FEATURE-001', 5);
    const ctx = makeCtx(['FEATURE-001', '--limit', '2'], root);
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('3 earlier event(s) hidden');
    expect(text).toContain('[4]');
    expect(text).not.toContain('[0]');
  });

  it('reports an empty journal honestly', async () => {
    const root = await tmpRoot();
    const file = path.join(root, '.ai-kit', 'journal', 'feature-runs', 'FEATURE-001.jsonl');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '', 'utf8');
    const ctx = makeCtx(['FEATURE-001'], root);
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    expect(ctx.out.join('')).toContain('is empty');
  });

  it('fails (exit 1) when the journal does not exist', async () => {
    const ctx = makeCtx(['FEATURE-404'], await tmpRoot());
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(1);
    expect(ctx.err.join('')).toContain('No journal found');
  });
});

describe('kit journal (verification)', () => {
  it('verifies a seeded chain (exit 0, human form)', async () => {
    const root = await tmpRoot();
    await seedEvents(root, 'FEATURE-001', 3);
    const ctx = makeCtx(['FEATURE-001', '--verify'], root);
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const text = ctx.out.join('');
    expect(text).toContain('Journal verified for FEATURE-001: 3 event(s)');
  });

  it('emits the verification result as JSON with --verify --json', async () => {
    const root = await tmpRoot();
    await seedEvents(root, 'FEATURE-001', 2);
    const ctx = makeCtx(['FEATURE-001', '--verify', '--json'], root);
    const result = await journalCommand.run(ctx);
    expect(result.exitCode).toBe(0);
    const payload = JSON.parse(ctx.out.join('')) as {
      featureId: string;
      valid: boolean;
      eventCount: number;
      lastHash?: string;
    };
    expect(payload.featureId).toBe('FEATURE-001');
    expect(payload.valid).toBe(true);
    expect(payload.eventCount).toBe(2);
    if (payload.eventCount > 0) {
      expect(payload.lastHash).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
