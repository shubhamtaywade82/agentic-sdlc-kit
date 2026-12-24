import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryPort } from './memory-port.js';

const cleanup: string[] = [];

afterEach(() => {
  while (cleanup.length > 0) {
    const item = cleanup.pop()!;
    try { rmSync(item, { recursive: true, force: true }); } catch { /* best effort */ }
  }
});

describe('createMemoryPort', () => {
  it('returns null when no project marker exists', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-memory-'));
    cleanup.push(dir);
    await expect(createMemoryPort(dir)).resolves.toBeNull();
  });

  it('returns null for a malformed marker', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-memory-'));
    cleanup.push(dir);
    writeFileSync(path.join(dir, '.amk-project.json'), '{not json');
    await expect(createMemoryPort(dir)).resolves.toBeNull();
  });

  it('recalls and commits through agent-memory-kit when a marker exists', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-memory-'));
    cleanup.push(dir);
    const projectId = randomUUID();
    writeFileSync(path.join(dir, '.amk-project.json'), JSON.stringify({
      schemaVersion: 1,
      projectId,
      createdAt: new Date().toISOString(),
    }));
    const dbPath = path.join(process.env.HOME ?? '', '.local', 'share', 'agent-memory-kit', 'projects', `${projectId}.db`);
    cleanup.push(dbPath);

    const port = await createMemoryPort(dir);
    expect(port).not.toBeNull();
    if (!port) return;

    const before = await port.recall({ query: 'health check endpoint' });
    expect(before).toHaveLength(0);

    await port.commit({
      id: 'mem-health',
      summary: 'Added a health check endpoint',
      created_at: new Date().toISOString(),
      review_status: 'accepted',
      confidence: 'verified',
    });

    const after = await port.recall({ query: 'health check endpoint' });
    expect(after.length).toBeGreaterThan(0);
    expect(after[0]?.summary).toContain('health check endpoint');
  });

  it('refuses to commit a summary that carries a secret', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-memory-'));
    cleanup.push(dir);
    const projectId = randomUUID();
    writeFileSync(path.join(dir, '.amk-project.json'), JSON.stringify({
      schemaVersion: 1,
      projectId,
      createdAt: new Date().toISOString(),
    }));
    const dbPath = path.join(process.env.HOME ?? '', '.local', 'share', 'agent-memory-kit', 'projects', `${projectId}.db`);
    cleanup.push(dbPath);

    const port = await createMemoryPort(dir);
    expect(port).not.toBeNull();
    if (!port) return;

    await expect(port.commit({
      id: 'mem-secret',
      summary: 'token=sk-abcdefghijklmnopqrstuvwxyz0123456789',
      created_at: new Date().toISOString(),
      review_status: 'accepted',
      confidence: 'verified',
    })).rejects.toThrow();
  });
});
