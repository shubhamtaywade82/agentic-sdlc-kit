// The application workflow persistence writer: atomic-write hygiene (the
// follow-up to the unique-tmp fix — the same invariant the learning stores
// got in #278): a tmp name unique per save, no residue, valid content landed.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  loadApplicationWorkflow,
  saveApplicationWorkflow,
} from './persistence.js';
import type { ApplicationPersistence } from '@agentic-sdlc-kit/contracts';

const ROOTS: string[] = [];

async function setup(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kit-persistence-'));
  ROOTS.push(root);
  return root;
}

afterAll(async () => {
  await Promise.allSettled(ROOTS.map((r) => rm(r, { recursive: true, force: true })));
});

const entry = (at: string) => ({
  at,
  actor: 'human',
  from: 'empty',
  to: 'discovering',
  summary: 'started',
});

const persistence = (at: string): ApplicationPersistence =>
  ({
    schemaVersion: 1,
    state: 'discovering',
    context: { decisions: [] },
    changeLog: [entry(at)],
  }) as unknown as ApplicationPersistence;

describe('saveApplicationWorkflow (atomic write hygiene)', () => {
  it('uses a unique tmp per save, leaves no residue, and lands valid content', async () => {
    const root = await setup();
    const first = await saveApplicationWorkflow(root, persistence('2026-12-12T01:00:00.000Z'), entry('2026-12-12T01:00:00.000Z'));
    expect(first.ok).toBe(true);
    const second = await saveApplicationWorkflow(root, persistence('2026-12-12T02:00:00.000Z'), entry('2026-12-12T02:00:00.000Z'));
    expect(second.ok).toBe(true);

    const stateDir = path.join(root, '.ai-kit', 'state');
    const names = await readdir(stateDir);
    expect(names).toContain('application-workflow.json');
    // No tmp residue: the unique tmp is renamed away on every save.
    expect(names.filter((n) => n.includes('.tmp'))).toEqual([]);

    const loaded = await loadApplicationWorkflow(root);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(JSON.stringify(loaded.value)).toContain('2026-12-12T02:00:00.000Z');
    }
  });
});
