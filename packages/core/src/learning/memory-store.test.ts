// packages/core/src/learning/memory-store.test.ts
//
// D2 (SMP-001): a missing memory.json is an empty store. A file that exists but cannot be read,
// parsed or validated is an explicit error that names the file, and the file is left untouched.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { KitError, Result } from '@agentic-sdlc-kit/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStore } from './memory-store.js';

const validEntry = {
  id: 'mem-1',
  type: 'semantic',
  domain: 'billing',
  summary: 's',
  content: 'c',
  confidence: 0.7,
  provenance: ['run-9'],
  appliedCount: 2,
  successCount: 1,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
};

function errorOf(result: Result<unknown>): KitError {
  if (result.ok) throw new Error(`expected an error, got ${JSON.stringify(result.value)}`);
  return result.error;
}

let root: string;
let file: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-core-memory-store-'));
  file = path.join(root, '.ai-kit', 'state', 'memory.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('MemoryStore.loadFromDisk (D2)', () => {
  it('treats a missing file as an empty store and creates nothing', async () => {
    await fs.rm(path.dirname(file), { recursive: true, force: true });
    const store = new MemoryStore();
    expect(await store.loadFromDisk(root)).toEqual({ ok: true, value: 0 });
    expect(store.size).toBe(0);
    await expect(fs.access(file)).rejects.toThrow();
  });

  it('loads a valid file and reports how many entries it holds', async () => {
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, entries: [validEntry] }), 'utf8');
    const store = new MemoryStore();
    expect(await store.loadFromDisk(root)).toEqual({ ok: true, value: 1 });
    expect(store.get('mem-1')?.confidence).toBe(0.7);
  });

  it('reports invalid JSON as an error that names the file and leaves it untouched', async () => {
    const corrupt = '{ "schemaVersion": 1, "entries": [';
    await fs.writeFile(file, corrupt, 'utf8');
    const store = new MemoryStore();
    const error = errorOf(await store.loadFromDisk(root));
    expect(error.code).toBe('CONTRACT_INVALID');
    expect(error.message).toContain(file);
    expect(store.size).toBe(0);
    expect(await fs.readFile(file, 'utf8')).toBe(corrupt);
  });

  it('reports a schema violation with the offending field and the file', async () => {
    const bad = { ...validEntry, confidence: 2 };
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, entries: [bad] }), 'utf8');
    const error = errorOf(await new MemoryStore().loadFromDisk(root));
    expect(error.message).toContain(file);
    expect(error.message).toContain('entries.0.confidence');
  });

  it('rejects an envelope without schemaVersion 1', async () => {
    await fs.writeFile(file, JSON.stringify({ entries: [validEntry] }), 'utf8');
    const error = errorOf(await new MemoryStore().loadFromDisk(root));
    expect(error.message).toContain('schemaVersion');
  });

  it('reports a relative KIT_STATE_DIR as an error that names the setting, not a rejection', async () => {
    const previous = process.env.KIT_STATE_DIR;
    process.env.KIT_STATE_DIR = 'relative/state';
    try {
      const error = errorOf(await new MemoryStore().loadFromDisk(root));
      expect(error.code).toBe('CONTRACT_INVALID');
      expect(error.message).toContain('KIT_STATE_DIR');
    } finally {
      if (previous === undefined) delete process.env.KIT_STATE_DIR;
      else process.env.KIT_STATE_DIR = previous;
    }
  });

  it('reports an unreadable path as an error instead of an empty store', async () => {
    await fs.mkdir(file);
    const error = errorOf(await new MemoryStore().loadFromDisk(root));
    expect(error.message).toContain(file);
  });
});

describe('MemoryStore.saveToDisk (atomic write hygiene)', () => {
  // The save must be atomic in the way execution-store documents ("unique tmp + rename"):
  // a tmp file unique per save, in the target's directory (so the rename is a same-filesystem
  // atomic move), leaving no tmp residue, and landing valid content. A shared tmp name lets
  // two concurrent kit processes interleave their writeFile calls into one file and persist
  // a corrupt memory.json that every later load then rejects.
  it('uses a unique tmp file per save and lands valid content with no residue', async () => {
    const first = new MemoryStore();
    first.put(validEntry);
    const second = new MemoryStore();
    second.put(validEntry);
    const spy = vi.spyOn(fs, 'rename');
    let tmps: string[] = [];
    try {
      await first.saveToDisk(root);
      await second.saveToDisk(root);
      tmps = spy.mock.calls.map((call) => String(call[0]));
    } finally {
      spy.mockRestore();
    }
    expect(tmps).toHaveLength(2);
    expect(new Set(tmps).size).toBe(2);
    for (const tmp of tmps) {
      expect(path.dirname(tmp)).toBe(path.dirname(file));
    }
    expect(await fs.readdir(path.dirname(file))).toEqual([path.basename(file)]);
    const parsed = JSON.parse(await fs.readFile(file, 'utf8')) as {
      schemaVersion: number;
      entries: unknown[];
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.entries).toHaveLength(1);
  });
});
