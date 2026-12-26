// The protected lesson lifecycle (PORT-6, ADR-0038): proposed lessons never
// influence sessions; only a human decision on the trail makes a lesson
// active; the trail and the file must agree, or the lesson is forged and
// ignored everywhere.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  activeProtectedLessons,
  createLesson,
  forgedActiveLessons,
  lessonsDir,
  loadLessons,
  recordRecurrence,
  transitionLesson,
  LESSON_JOURNAL_CHAIN,
} from './lesson-store.js';
import { readJournal } from '../workflows/journal.js';

let root: string;
let cleanup: string[] = [];

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'lesson-store-'));
  cleanup.push(root);
});

afterEach(async () => {
  await Promise.all(cleanup.map((d) => rm(d, { recursive: true, force: true })));
  cleanup = [];
});

const INPUT = {
  story: 'FEATURE-001',
  target: 'rule' as const,
  severity: 'medium' as const,
  title: 'Consider abuse limits for endpoints that send email',
  tags: ['security'],
  whatHappened: 'The design shipped an email endpoint without a rate limit.',
  rootCause: 'The design template has no abuse-limit checklist item.',
  correction: 'Add a rate limit to every endpoint that sends email.',
  encodingProposal: 'Add the checklist item to the design skill.',
  evidence: 'Review finding on PR #12.',
};

async function propose(overrides: Partial<typeof INPUT> = {}) {
  const res = await createLesson(root, { ...INPUT, ...overrides });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
}

describe('createLesson', () => {
  it('writes a proposed lesson with a date-ordered id and the five sections', async () => {
    const lesson = await propose();
    expect(lesson.id).toMatch(/^L-\d{8}-001$/);
    expect(lesson.status).toBe('proposed');
    expect(lesson.recurrences).toBe(1);
    const dir = await readFile(path.join(lessonsDir(root), `${lesson.id}-consider-abuse-limits-for-endpoints-that.md`), 'utf8');
    expect(dir).toContain('## Correction');
    expect(dir).toContain('Add a rate limit to every endpoint that sends email.');
    expect(dir).toContain('status: proposed');
  });

  it('numbers a second same-day lesson 002 without reading the id from the file name', async () => {
    await propose();
    const second = await propose({ title: 'Another lesson' });
    expect(second.id).toMatch(/-002$/);
  });

  it('a proposed lesson is never injected', async () => {
    await propose();
    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.value).toEqual([]);
  });
});

describe('recordRecurrence', () => {
  it('increments recurrences and refreshes lastSeen', async () => {
    const lesson = await propose();
    const res = await recordRecurrence(root, lesson.id);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.recurrences).toBe(2);
      expect(res.value.lastSeen >= lesson.lastSeen).toBe(true);
    }
    const again = await recordRecurrence(root, lesson.id);
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.value.recurrences).toBe(3);
  });

  it('refuses an unknown id', async () => {
    const res = await recordRecurrence(root, 'L-20260101-999');
    expect(res.ok).toBe(false);
  });
});

describe('transitionLesson', () => {
  const agent = { kind: 'agent', host: 'claude-code' } as const;

  it('refuses an agent that marks a lesson encoded, before touching anything', async () => {
    const lesson = await propose();
    await transitionLesson(root, { id: lesson.id, to: 'active', actor: { kind: 'human' }, by: 'Priya' });
    const res = await transitionLesson(root, { id: lesson.id, to: 'encoded', actor: agent, by: 'claude-code', encodedRef: 'R-1.md' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toContain('HUMAN_ONLY');
    const loaded = await loadLessons(root);
    expect(loaded.ok && loaded.value.lessons[0]?.status).toBe('active');
  });

  it('lets an agent activate and reject a lesson, on the record as the agent and never as a person', async () => {
    const lesson = await propose();
    const activated = await transitionLesson(root, { id: lesson.id, to: 'active', actor: agent, by: 'claude-code' });
    expect(activated.ok).toBe(true);
    const active = await activeProtectedLessons(root);
    expect(active.ok && active.value.map((l) => l.id)).toEqual([lesson.id]);
    expect(await forgedActiveLessons(root)).toEqual({ ok: true, value: [] });

    expect((await transitionLesson(root, { id: lesson.id, to: 'rejected', actor: agent, by: 'claude-code' })).ok).toBe(true);
    const trail = (await readFile(path.join(lessonsDir(root), 'decisions.jsonl'), 'utf8')).trim().split('\n');
    expect(trail.map((line) => (JSON.parse(line) as { by: string }).by)).toEqual(['agent', 'agent']);
    const journal = await readJournal(root, LESSON_JOURNAL_CHAIN);
    expect(journal.ok && journal.value.map((e) => e.actor)).toEqual([agent, agent]);
  });

  it('activates a proposed lesson: trail first, file second, journal third', async () => {
    const lesson = await propose();
    const res = await transitionLesson(root, {
      id: lesson.id,
      to: 'active',
      actor: { kind: 'human' },
      by: 'Priya',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.status).toBe('active');
      expect(res.value.decidedBy).toBe('Priya');
    }
    const trail = (await readFile(path.join(lessonsDir(root), 'decisions.jsonl'), 'utf8')).trim().split('\n');
    expect(JSON.parse(trail[0] ?? '')).toMatchObject({ id: lesson.id, status: 'active', by: 'human' });

    const journal = await readJournal(root, LESSON_JOURNAL_CHAIN);
    expect(journal.ok).toBe(true);
    if (journal.ok) {
      expect(journal.value.map((e) => e.kind)).toEqual(['lesson.activated']);
      expect(journal.value[0]?.payload['by']).toBe('Priya');
    }
  });

  it('an activated lesson is injected with its correction line, severest first', async () => {
    const low = await propose({ severity: 'low', correction: 'Prefer fixtures over ad-hoc seeds.' });
    const high = await propose({ severity: 'high', correction: 'Never commit .env files.' });
    for (const lesson of [low, high]) {
      const res = await transitionLesson(root, { id: lesson.id, to: 'active', actor: { kind: 'human' }, by: 'Priya' });
      expect(res.ok).toBe(true);
    }
    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) {
      expect(active.value.map((l) => l.id)).toEqual([high.id, low.id]);
      expect(active.value[0]?.summary).toBe('Never commit .env files.');
    }
  });

  it('rejecting a proposed lesson needs a reason and never injects it', async () => {
    const lesson = await propose();
    const noReason = await transitionLesson(root, {
      id: lesson.id,
      to: 'rejected',
      actor: { kind: 'human' },
      by: 'Priya',
    });
    // rejection does not REQUIRE --reason at the store level (the CLI does); it must still work without it
    expect(noReason.ok).toBe(true);
    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.value).toEqual([]);
  });

  it('encoding requires a ref, moves from active, and stops injection', async () => {
    const lesson = await propose();
    await transitionLesson(root, { id: lesson.id, to: 'active', actor: { kind: 'human' }, by: 'Priya' });
    const noRef = await transitionLesson(root, { id: lesson.id, to: 'encoded', actor: { kind: 'human' }, by: 'Priya' });
    expect(noRef.ok).toBe(false);

    const res = await transitionLesson(root, {
      id: lesson.id,
      to: 'encoded',
      actor: { kind: 'human' },
      by: 'Priya',
      encodedRef: 'constitution/rules/R-101.md',
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.encodedRef).toBe('constitution/rules/R-101.md');
    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.value).toEqual([]);
  });

  it('refuses transitions from the wrong state', async () => {
    const lesson = await propose();
    const encode = await transitionLesson(root, { id: lesson.id, to: 'encoded', actor: { kind: 'human' }, by: 'P' });
    expect(encode.ok).toBe(false);
    const activate = await transitionLesson(root, { id: lesson.id, to: 'active', actor: { kind: 'human' }, by: 'P' });
    expect(activate.ok).toBe(true);
    const reActivate = await transitionLesson(root, { id: lesson.id, to: 'active', actor: { kind: 'human' }, by: 'P' });
    expect(reActivate.ok).toBe(false);
  });
});

describe('forged active lessons', () => {
  it('does not trust a trail line that names another kind of actor than the journal', async () => {
    const lesson = await propose();
    const actor = { kind: 'agent', host: 'cursor' } as const;
    await transitionLesson(root, { id: lesson.id, to: 'active', actor, by: 'cursor' });
    const trail = path.join(lessonsDir(root), 'decisions.jsonl');
    await writeFile(trail, (await readFile(trail, 'utf8')).replace('"by":"agent"', '"by":"human"'));
    expect(await forgedActiveLessons(root)).toEqual({ ok: true, value: [lesson.id] });
  });

  it('does not trust a human-shaped decision without a journal event', async () => {
    const lesson = await propose();
    const file = (await loadLessons(root)).value?.paths.get(lesson.id);
    expect(file).toBeDefined();
    const text = await readFile(file as string, 'utf8');
    await writeFile(file as string, text.replace('status: proposed', 'status: active'), 'utf8');
    await writeFile(
      path.join(lessonsDir(root), 'decisions.jsonl'),
      `${JSON.stringify({ id: lesson.id, status: 'active', by: 'human', at: new Date().toISOString() })}\n`,
    );

    const forged = await forgedActiveLessons(root);
    expect(forged.ok).toBe(true);
    if (forged.ok) expect(forged.value).toEqual([lesson.id]);
    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.value).toEqual([]);
  });

  it('a corrupted journal cannot prove an otherwise human decision', async () => {
    const lesson = await propose();
    await transitionLesson(root, { id: lesson.id, to: 'active', actor: { kind: 'human' }, by: 'Priya' });
    const journal = path.join(root, '.ai-kit', 'journal', 'feature-runs', `${LESSON_JOURNAL_CHAIN}.jsonl`);
    await writeFile(journal, '{"broken":true}\n');

    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(false);
  });

  it('a file edited to active without a trail decision is detected and never injected', async () => {
    const lesson = await propose();
    const file = (await loadLessons(root)).value?.paths.get(lesson.id);
    expect(file).toBeDefined();
    const text = await readFile(file as string, 'utf8');
    await writeFile(file as string, text.replace('status: proposed', 'status: active'), 'utf8');

    const forged = await forgedActiveLessons(root);
    expect(forged.ok).toBe(true);
    if (forged.ok) expect(forged.value).toEqual([lesson.id]);

    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.value).toEqual([]);
  });

  it('a decision recorded by an agent on the trail is not proof', async () => {
    const lesson = await propose();
    // The trail line exists but says the decision was made by an agent.
    await writeFile(
      path.join(lessonsDir(root), 'decisions.jsonl'),
      `${JSON.stringify({ id: lesson.id, status: 'active', by: 'agent', at: new Date().toISOString() })}\n`,
    );
    const file = (await loadLessons(root)).value?.paths.get(lesson.id);
    const text = await readFile(file as string, 'utf8');
    await writeFile(file as string, text.replace('status: proposed', 'status: active'), 'utf8');

    const active = await activeProtectedLessons(root);
    expect(active.ok).toBe(true);
    if (active.ok) expect(active.value).toEqual([]);
  });
});
