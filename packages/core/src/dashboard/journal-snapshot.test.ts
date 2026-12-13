// packages/core/src/dashboard/journal-snapshot.test.ts
//
// The feed and governance sections are windows over a real chain. Thirty
// events are appended through the kit's own journal writer, so the bounds are
// tested against the same records the dashboard reads in production.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUN_EVENT_WINDOW } from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent, journalPath } from '../workflows/journal.js';
import { buildJournalSections } from './journal-snapshot.js';

async function appendMany(root: string, count: number, kindOf: (i: number) => 'criteria.accepted' | 'phase.recorded'): Promise<void> {
  for (let i = 0; i < count; i++) {
    const res = await appendJournalEvent(root, {
      featureId: 'FEATURE-900',
      kind: kindOf(i),
      actor: { kind: 'human' },
      payload: { n: i },
      ts: new Date(Date.UTC(2026, 11, 12, 10, 0, i)).toISOString(),
    });
    if (!res.ok) throw new Error(res.error.message);
  }
}

describe('buildJournalSections bounds', () => {
  it('the feed and the governance list each hold the last RUN_EVENT_WINDOW events, in seq order', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'journal-window-'));
    await appendMany(root, 30, () => 'criteria.accepted');
    const sections = await buildJournalSections(root, 'FEATURE-900');
    expect(RUN_EVENT_WINDOW).toBe(20);
    expect(sections.journal).toMatchObject({ status: 'ok', eventCount: 30, anchor: 'match' });
    expect(sections.events.items.map((i) => i.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 10));
    expect(sections.governance.items.map((i) => i.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 10));
  });

  it('the governance list keeps only governance kinds, so ordinary phase events do not appear in it', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'journal-kinds-'));
    await appendMany(root, 25, (i) => (i % 2 === 0 ? 'criteria.accepted' : 'phase.recorded'));
    const sections = await buildJournalSections(root, 'FEATURE-900');
    expect(sections.events.items).toHaveLength(20);
    expect(sections.governance.items).toHaveLength(13);
    expect(sections.governance.items.every((i) => i.kind === 'criteria.accepted')).toBe(true);
    expect(sections.governance.status).toBe('partial');
  });

  it('projects events to identity fields and never copies the payload', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'journal-payload-'));
    await appendMany(root, 1, () => 'phase.recorded');
    const [item] = (await buildJournalSections(root, 'FEATURE-900')).events.items;
    expect(Object.keys(item ?? {}).sort()).toEqual(['actorKind', 'hash', 'kind', 'seq', 'taskId', 'ts']);
    expect(item?.taskId).toBeNull();
  });

  it('a chain that does not verify makes every journal-derived section unavailable, with the cause', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'journal-broken-'));
    await appendMany(root, 3, () => 'phase.recorded');
    const file = journalPath(root, 'FEATURE-900');
    const lines = (await fs.readFile(file, 'utf8')).split('\n').filter(Boolean);
    lines[1] = lines[1]!.replace(/"hash":"[0-9a-f]{64}"/, '"hash":"' + '0'.repeat(64) + '"');
    await fs.writeFile(file, lines.join('\n') + '\n', 'utf8');
    const sections = await buildJournalSections(root, 'FEATURE-900');
    expect(sections.journal.status).toBe('unavailable');
    expect(sections.journal.reason).toContain('Journal chain violation');
    expect(sections.events).toMatchObject({ status: 'unavailable', items: [] });
    expect(sections.governance).toMatchObject({ status: 'unavailable', items: [] });
  });
});
