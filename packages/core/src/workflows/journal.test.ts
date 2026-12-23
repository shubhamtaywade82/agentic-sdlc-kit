// packages/core/src/workflows/journal.test.ts
//
// Tests for the hash-chained execution journal (ADR-0021 §3): append,
// chain linkage, verification, and tamper detection.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { JournalEvent } from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent, journalAnchorPath, journalPath, readJournal, verifyJournal } from './journal.js';

async function tempRoot(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'kit-journal-'));
}

const ACTOR = { kind: 'human' } as const;

describe('appendJournalEvent', () => {
  it('creates a genesis event (seq 0, prevHash GENESIS) with a valid digest', async () => {
    const root = await tempRoot();
    const res = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'workflow.started',
      actor: ACTOR,
      payload: { taskCount: 1 },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.seq).toBe(0);
    expect(res.value.prevHash).toBe('GENESIS');
    expect(res.value.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('chains subsequent events to the previous hash with increasing seq', async () => {
    const root = await tempRoot();
    const first = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'workflow.started',
      actor: ACTOR,
      payload: {},
    });
    const second = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      taskId: 'TASK-001',
      kind: 'phase.recorded',
      actor: ACTOR,
      payload: { phase: 'red' },
    });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.value.seq).toBe(1);
    expect(second.value.prevHash).toBe(first.value.hash);
  });

  it('persists one JSON line per event', async () => {
    const root = await tempRoot();
    await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'workflow.started',
      actor: ACTOR,
      payload: {},
    });
    await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'workflow.finalized',
      actor: ACTOR,
      payload: { status: 'passed' },
    });
    const text = await fs.readFile(journalPath(root, 'FEATURE-001'), 'utf8');
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
  });

  it('defensively redacts secret-looking payload strings at the boundary', async () => {
    const root = await tempRoot();
    const token = `ghp_${'abcdefghijklmnopqrstuvwxyz1234567890'}`; // matches github-token rule
    const res = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'phase.failed',
      actor: ACTOR,
      payload: {
        evidence: `exit=1 — token ${token} leaked into output`,
      },
    });
    expect(res.ok).toBe(true);
    const text = await fs.readFile(journalPath(root, 'FEATURE-001'), 'utf8');
    expect(text).not.toContain(token);
    expect(text).toContain('[REDACTED');
  });

  it('recursively redacts secret strings inside nested objects and arrays', async () => {
    const root = await tempRoot();
    const token = `ghp_${'abcdefghijklmnopqrstuvwxyz1234567890'}`;
    const res = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'phase.failed',
      actor: ACTOR,
      payload: {
        metadata: { nested: token },
        outputs: [{ header: `Authorization: Bearer ${token}` }],
      },
    });
    expect(res.ok).toBe(true);
    const text = await fs.readFile(journalPath(root, 'FEATURE-001'), 'utf8');
    expect(text).not.toContain(token);
    expect(text).toContain('[REDACTED');
  });

  it('preserves Date instances during recursive redaction', async () => {
    const root = await tempRoot();
    const when = new Date('2026-01-01T00:00:00.000Z');
    const token = `ghp_${'abcdefghijklmnopqrstuvwxyz1234567890'}`;
    const res = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'phase.failed',
      actor: ACTOR,
      payload: { when, nested: { token } },
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.payload['when']).toBeInstanceOf(Date);
    const text = await fs.readFile(journalPath(root, 'FEATURE-001'), 'utf8');
    expect(text).toContain('2026-01-01T00:00:00.000Z');
    expect(text).not.toContain(token);
  });

  it('serializes concurrent appendJournalEvent calls into an unbroken hash chain', async () => {
    const root = await tempRoot();
    const results = await Promise.all(
      [0, 1, 2, 3, 4, 5].map((n) =>
        appendJournalEvent(root, {
          featureId: 'FEATURE-001',
          kind: 'phase.recorded',
          actor: ACTOR,
          payload: { index: n },
        }),
      ),
    );
    for (const r of results) expect(r.ok).toBe(true);
    const verified = await verifyJournal(root, 'FEATURE-001');
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.value.eventCount).toBe(6);
  });

  it('never throws on IO failure (observability must not block the workflow)', async () => {
    // A FILE where the journal DIRECTORY should be forces mkdir to fail.
    const root = await tempRoot();
    await fs.writeFile(path.join(root, '.ai-kit'), 'not a directory', 'utf8');
    const res = await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'workflow.started',
      actor: ACTOR,
      payload: {},
    });
    expect(res.ok).toBe(false);
  });
});

describe('journal lock delegation', () => {
  it('uses the shared directory lock instead of reclaiming a lock path itself', async () => {
    // The journal is split into ./journal/*.ts behind the ./journal.ts barrel;
    // the lock discipline lives in that module family, so inspect all of it.
    const moduleDir = new URL('./journal/', import.meta.url);
    const moduleSources = await Promise.all(
      (await fs.readdir(moduleDir)).map((name) => fs.readFile(new URL(name, moduleDir), 'utf8')),
    );
    const source = [
      await fs.readFile(new URL('./journal.ts', import.meta.url), 'utf8'),
      ...moduleSources,
    ].join('\n');
    expect(source).toContain('withDirectoryLock');
    expect(source).not.toContain('tryReclaimStaleLock');
  });
});

describe('readJournal', () => {
  it('returns an error for a missing journal', async () => {
    const root = await tempRoot();
    const res = await readJournal(root, 'FEATURE-404');
    expect(res.ok).toBe(false);
  });

  it('round-trips appended events', async () => {
    const root = await tempRoot();
    await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'workflow.started',
      actor: ACTOR,
      payload: { taskCount: 2 },
    });
    const res = await readJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toHaveLength(1);
    expect(res.value[0]?.kind).toBe('workflow.started');
  });

  it('rejects a line that violates the event contract', async () => {
    const root = await tempRoot();
    const file = journalPath(root, 'FEATURE-001');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{"not":"an event"}\n', 'utf8');
    const res = await readJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(false);
  });
});

describe('verifyJournal', () => {
  async function chainOf(root: string, count: number): Promise<JournalEvent[]> {
    const events: JournalEvent[] = [];
    for (let i = 0; i < count; i++) {
      const res = await appendJournalEvent(root, {
        featureId: 'FEATURE-001',
        taskId: 'TASK-001',
        kind: 'phase.recorded',
        actor: ACTOR,
        payload: { seq: i },
      });
      if (res.ok) events.push(res.value);
    }
    return events;
  }

  it('verifies an intact chain and reports the last hash as an anchor', async () => {
    const root = await tempRoot();
    const events = await chainOf(root, 3);
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.eventCount).toBe(3);
    expect(res.value.lastHash).toBe(events[2]?.hash);
  });

  it('detects a mutated payload (hash mismatch)', async () => {
    const root = await tempRoot();
    await chainOf(root, 2);
    const file = journalPath(root, 'FEATURE-001');
    const lines = (await fs.readFile(file, 'utf8')).split('\n').filter((l) => l.trim());
    const first = JSON.parse(lines[0] ?? '{}') as { payload: Record<string, unknown> };
    first.payload['seq'] = 999; // mutate WITHOUT recomputing the hash
    lines[0] = JSON.stringify(first);
    await fs.writeFile(file, `${lines.join('\n')}\n`, 'utf8');
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain('seq 0');
  });

  it('detects a deleted middle event (seq gap)', async () => {
    const root = await tempRoot();
    await chainOf(root, 3);
    const file = journalPath(root, 'FEATURE-001');
    const lines = (await fs.readFile(file, 'utf8')).split('\n').filter((l) => l.trim());
    lines.splice(1, 1); // remove the middle event
    await fs.writeFile(file, `${lines.join('\n')}\n`, 'utf8');
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain('expected seq 1');
  });

  it('detects a broken prevHash link', async () => {
    const root = await tempRoot();
    await chainOf(root, 2);
    const file = journalPath(root, 'FEATURE-001');
    const lines = (await fs.readFile(file, 'utf8')).split('\n').filter((l) => l.trim());
    const second = JSON.parse(lines[1] ?? '{}') as { prevHash: string };
    second.prevHash = '0'.repeat(64); // valid shape, wrong link
    lines[1] = JSON.stringify(second);
    await fs.writeFile(file, `${lines.join('\n')}\n`, 'utf8');
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(false);
  });

  it('fails for a missing journal (honest: nothing to verify)', async () => {
    const root = await tempRoot();
    const res = await verifyJournal(root, 'FEATURE-404');
    expect(res.ok).toBe(false);
  });
});

describe('verifyJournal tail anchor (WF-05)', () => {
  it('reports anchor match after appends', async () => {
    const root = await tempRoot();
    const events: JournalEvent[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await appendJournalEvent(root, {
        featureId: 'FEATURE-001',
        kind: 'phase.recorded',
        actor: ACTOR,
        payload: { seq: i },
      });
      if (res.ok) events.push(res.value);
    }
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.anchor).toBe('match');
    expect(res.value.anchorHash).toBe(events[2]?.hash);
  });

  it('detects a re-chained tail truncation the chain alone would miss', async () => {
    const root = await tempRoot();
    for (let i = 0; i < 3; i++) {
      await appendJournalEvent(root, {
        featureId: 'FEATURE-001',
        kind: 'phase.recorded',
        actor: ACTOR,
        payload: { seq: i },
      });
    }
    // Sophisticated attacker: drop the last event AND fix the chain, so
    // linkage/hash verification alone still passes.
    const file = journalPath(root, 'FEATURE-001');
    const lines = (await fs.readFile(file, 'utf8')).split('\n').filter((l) => l.trim());
    lines.pop();
    await fs.writeFile(file, `${lines.join('\n')}\n`, 'utf8');
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(true); // chain itself re-verifies
    if (!res.ok) return;
    expect(res.value.eventCount).toBe(2);
    expect(res.value.anchor).toBe('truncated'); // ...but the anchor disagrees
  });

  it('reports an absent anchor as absent (pre-WF-05 journals)', async () => {
    const root = await tempRoot();
    await appendJournalEvent(root, {
      featureId: 'FEATURE-001',
      kind: 'phase.recorded',
      actor: ACTOR,
      payload: { seq: 0 },
    });
    const anchor = path.join(path.dirname(journalPath(root, 'FEATURE-001')), 'FEATURE-001.anchor.json');
    await fs.unlink(anchor);
    const res = await verifyJournal(root, 'FEATURE-001');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.anchor).toBe('absent');
    expect(res.value.anchorHash).toBeUndefined();
  });
});

describe('appendJournalEvent reads only the tail (#57)', () => {
  const FEATURE = 'FEATURE-001';
  const event = (payload: Record<string, unknown>) => ({
    featureId: FEATURE,
    kind: 'phase.recorded' as const,
    actor: ACTOR,
    payload,
  });

  /** Total bytes read from every file handle opened while `run` executes. */
  async function bytesReadBy(run: () => Promise<unknown>): Promise<number> {
    let total = 0;
    const realOpen = fs.open;
    const spy = vi.spyOn(fs, 'open').mockImplementation(async (file: string, flags?: string) => {
      const handle = await realOpen(file, flags);
      return new Proxy(handle, {
        get(target, prop) {
          if (prop === 'read') {
            return async (buffer: Buffer, offset: number, length: number, position: number) => {
              const result = await target.read(buffer, offset, length, position);
              total += result.bytesRead;
              return result;
            };
          }
          const value: unknown = Reflect.get(target, prop, target);
          return typeof value === 'function'
            ? (value as (...args: unknown[]) => unknown).bind(target)
            : value;
        },
      });
    });
    try {
      await run();
    } finally {
      spy.mockRestore();
    }
    return total;
  }

  it('appending to a journal over 1 MB reads a small tail and never the whole file', async () => {
    const root = await tempRoot();
    for (let i = 0; i < 40; i++) {
      await appendJournalEvent(root, event({ evidence: 'x'.repeat(40_000) }));
    }
    const size = (await fs.stat(journalPath(root, FEATURE))).size;
    expect(size).toBeGreaterThan(1_000_000);

    const readFileSpy = vi.spyOn(fs, 'readFile');
    const bytes = await bytesReadBy(() => appendJournalEvent(root, event({})));
    // The lock reads its own small holder file; the journal itself must never be read whole.
    const journalReads = readFileSpy.mock.calls.filter(
      ([file]) => String(file) === journalPath(root, FEATURE),
    ).length;
    readFileSpy.mockRestore();

    expect(journalReads).toBe(0);
    expect(bytes).toBeLessThan(size / 10);
    const verified = await verifyJournal(root, FEATURE);
    expect(verified.ok && verified.value.eventCount).toBe(41);
  });

  it('reads a last line longer than one chunk and still chains correctly', async () => {
    const root = await tempRoot();
    await appendJournalEvent(root, event({ evidence: 'y'.repeat(100_000) }));
    const second = await appendJournalEvent(root, event({}));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.seq).toBe(1);
    const verified = await verifyJournal(root, FEATURE);
    expect(verified.ok && verified.value.eventCount).toBe(2);
  });

  it('refuses to append onto a torn last line, and leaves the file unchanged', async () => {
    const root = await tempRoot();
    await appendJournalEvent(root, event({}));
    const file = journalPath(root, FEATURE);
    await fs.appendFile(file, '{"seq":1,"hash":', 'utf8');
    const before = await fs.readFile(file, 'utf8');

    const res = await appendJournalEvent(root, event({}));

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.message).toContain('not valid JSON');
    expect(await fs.readFile(file, 'utf8')).toBe(before);
  });
});

describe('journal path safety', () => {
  const escapingIds = ['../x', 'a/b', 'a\\b', '..', '.', 'x\0y'];

  it('should refuse a feature id that escapes the state directory', () => {
    for (const id of escapingIds) {
      expect(() => journalPath('/repo', id)).toThrow(/Invalid feature id/);
      expect(() => journalAnchorPath('/repo', id)).toThrow(/Invalid feature id/);
    }
  });

  it('should accept the feature ids that work today', () => {
    for (const id of ['FEAT-1', 'BUG-001', 'feat.2', 'my feature']) {
      expect(journalPath('/repo', id)).toBe(
        path.join('/repo', '.ai-kit', 'journal', 'feature-runs', `${id}.jsonl`),
      );
      expect(journalAnchorPath('/repo', id)).toBe(
        path.join('/repo', '.ai-kit', 'journal', 'feature-runs', `${id}.anchor.json`),
      );
    }
  });
});
