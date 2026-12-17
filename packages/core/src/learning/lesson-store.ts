// packages/core/src/learning/lesson-store.ts
//
// Protected lesson lifecycle storage (PORT-6, ADR-0038). One markdown
// file per lesson under .ai-kit/learning/lessons/L-<date>-<n>.md with
// zod-validated front matter, plus an append-only decisions.jsonl
// trail in the same directory.
//
// The trail is the trust boundary: `transitionLesson` appends the
// human's decision to decisions.jsonl BEFORE rewriting the lesson
// file, and every consumer (injection, index) cross-checks the file's
// status against the trail. A lesson whose file says 'active' with no
// matching 'active' decision in the trail is FORGED — an agent edit —
// and is ignored with a warning, never injected. The order matters:
// if the file rewrite fails after the trail append, the lesson stays
// unactivated in its file and the stray trail line is harmless (the
// file is the claim, the trail is the proof, and the CHECK always
// requires both to agree).
//
// Agents may: new, recur, list, candidates, index, and supply lesson
// CONTENT for the human to review. Only `transitionLesson` changes
// status, and it is reached only through the human-only CLI commands
// (ADR-0021 declared actor; the CLI refuses agent hosts, exit 3).
//
// Failure honesty: a lessons directory that cannot be read is an
// error (the human must know), except ENOENT (no lessons yet — the
// ordinary empty state). A single malformed lesson file is skipped
// with a warning line, never silently dropped: `list` reports it,
// `index` names it, injection ignores it.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  err,
  ok,
  type BriefLesson,
  type LessonDecision,
  type LessonSeverity,
  type LessonStatus,
  type LessonTarget,
  type JournalEvent,
  type ProtectedLesson,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import {
  LessonDecisionSchema,
  ProtectedLessonSchema,
} from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';
import { appendJournalEvent, journalPath, readJournal, verifyJournal } from '../workflows/journal.js';

/** The journal chain that records lesson transitions (one per repository). */
export const LESSON_JOURNAL_CHAIN = 'protected-lessons';

export function lessonsDir(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'learning', 'lessons');
}

function decisionsPath(projectRoot: string, env: NodeJS.ProcessEnv): string {
  return path.join(lessonsDir(projectRoot, env), 'decisions.jsonl');
}

export function lessonIndexPath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(lessonsDir(projectRoot, env), 'INDEX.md');
}

// ---------------------------------------------------------------------------
// Front matter parsing/serialization — the smallest honest subset of YAML:
// `key: value` lines, no nesting, no quotes needed for our fields (tags are
// comma-separated; strings never contain ': ').
// ---------------------------------------------------------------------------

export function serializeFrontMatter(lesson: ProtectedLesson): string {
  const lines = [
    `id: ${lesson.id}`,
    `title: ${lesson.title}`,
    `story: ${lesson.story}`,
    `target: ${lesson.target}`,
    `severity: ${lesson.severity}`,
    `status: ${lesson.status}`,
    `recurrences: ${lesson.recurrences}`,
    `createdAt: ${lesson.createdAt}`,
    `lastSeen: ${lesson.lastSeen}`,
    `tags: ${lesson.tags.join(',')}`,
  ];
  if (lesson.decidedBy !== undefined) lines.push(`decidedBy: ${lesson.decidedBy}`);
  if (lesson.decidedAt !== undefined) lines.push(`decidedAt: ${lesson.decidedAt}`);
  if (lesson.encodedRef !== undefined) lines.push(`encodedRef: ${lesson.encodedRef}`);
  if (lesson.rejectReason !== undefined) lines.push(`rejectReason: ${lesson.rejectReason}`);
  return lines.join('\n');
}

function parseFrontMatter(text: string): Record<string, string> | null {
  // 's' (dotAll): the front matter block spans lines — without it '.'
  // does not match a newline in JavaScript regular expressions.
  const m = /^---\n(.*?)\n---\n([\s\S]*)$/s.exec(text);
  if (m === null || m[1] === undefined) return null;
  const fm: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return fm;
}

function lessonFromFrontMatter(fm: Record<string, string>): ProtectedLesson | null {
  const parsed = ProtectedLessonSchema.safeParse({
    schemaVersion: 1,
    id: fm['id'],
    title: fm['title'],
    story: fm['story'] ?? 'unscoped',
    target: fm['target'],
    severity: fm['severity'],
    status: fm['status'],
    recurrences: Number(fm['recurrences'] ?? '0'),
    createdAt: fm['createdAt'] ?? '',
    lastSeen: fm['lastSeen'] ?? '',
    tags: (fm['tags'] ?? '').split(',').filter((t) => t.length > 0),
    ...(fm['decidedBy'] !== undefined ? { decidedBy: fm['decidedBy'] } : {}),
    ...(fm['decidedAt'] !== undefined ? { decidedAt: fm['decidedAt'] } : {}),
    ...(fm['encodedRef'] !== undefined ? { encodedRef: fm['encodedRef'] } : {}),
    ...(fm['rejectReason'] !== undefined ? { rejectReason: fm['rejectReason'] } : {}),
  });
  return parsed.success ? parsed.data : null;
}

/** The body's `## Correction` section, as the single instruction to inject. */
export function correctionLine(body: string): string {
  // 'm': the heading sits mid-body, so '^' must anchor per line, not at the string start.
  const m = /^## Correction[^\n]*\n([\s\S]*?)(?=\n## |\n?$)/m.exec(body);
  if (m === null || m[1] === undefined) return '';
  for (const line of m[1].split('\n')) {
    const t = line.replace(/^[ -*]+/, '').trim();
    if (t.length > 0 && !t.startsWith('<')) return t;
  }
  return '';
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

async function readDecisions(projectRoot: string, env: NodeJS.ProcessEnv): Promise<Result<LessonDecision[]>> {
  let text: string;
  try {
    text = await fs.readFile(decisionsPath(projectRoot, env), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the lesson decisions trail', {}, cause));
  }
  const out: LessonDecision[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      return err(Errors.contractInvalid('the lesson decisions trail has a line that is not JSON', {}));
    }
    const parsed = LessonDecisionSchema.safeParse(json);
    if (!parsed.success) {
      return err(Errors.contractInvalid('the lesson decisions trail has an invalid line', {}));
    }
    out.push(parsed.data);
  }
  return ok(out);
}

/** The latest decision per lesson id. */
async function latestDecisions(projectRoot: string, env: NodeJS.ProcessEnv): Promise<Result<Map<string, LessonDecision>>> {
  const res = await readDecisions(projectRoot, env);
  if (!res.ok) return res;
  const map = new Map<string, LessonDecision>();
  for (const d of res.value) map.set(d.id, d); // later lines win
  return ok(map);
}

async function verifiedDecisions(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<Result<Map<string, LessonDecision>>> {
  const decisions = await latestDecisions(projectRoot, env);
  if (!decisions.ok) return decisions;
  const events = await verifiedLessonEvents(projectRoot);
  if (!events.ok) return events;
  return ok(matchDecisions(decisions.value, events.value));
}

async function verifiedLessonEvents(projectRoot: string): Promise<Result<JournalEvent[]>> {
  let journalExists = true;
  try {
    await fs.access(journalPath(projectRoot, LESSON_JOURNAL_CHAIN));
  } catch (cause) {
    if ((cause as { code?: string }).code !== 'ENOENT') {
      return err(Errors.internal('cannot access the protected-lessons journal', {}, cause));
    }
    journalExists = false;
  }
  if (!journalExists) return ok([]);
  const verified = await verifyJournal(projectRoot, LESSON_JOURNAL_CHAIN);
  if (!verified.ok) return verified;
  if (verified.value.anchor !== 'match') {
    return err(Errors.contractInvalid('the protected-lessons journal has no matching tail anchor', {}));
  }
  return readJournal(projectRoot, LESSON_JOURNAL_CHAIN);
}

function matchDecisions(
  decisions: Map<string, LessonDecision>,
  events: JournalEvent[],
): Map<string, LessonDecision> {
  const proof = new Map<string, { status: LessonStatus; actor: string }>();
  for (const event of events) {
    if (!['lesson.activated', 'lesson.encoded', 'lesson.rejected'].includes(event.kind)) continue;
    const id = event.payload['lessonId'];
    const status = event.payload['to'];
    if (typeof id === 'string' && typeof status === 'string') {
      proof.set(id, { status: status as LessonStatus, actor: event.actor.kind });
    }
  }
  return new Map([...decisions].filter(([id, decision]) => {
    const event = proof.get(id);
    return decision.by === 'human' && event?.actor === 'human' && event.status === decision.status;
  }));
}

export interface LoadedLessons {
  readonly lessons: ProtectedLesson[];
  /** Bodies keyed by lesson id (for the correction line). */
  readonly bodies: Map<string, string>;
  /** Paths keyed by lesson id (for transitions). */
  readonly paths: Map<string, string>;
  /** Ids of files that did not parse, with the file name. */
  readonly malformed: ReadonlyArray<{ id: string; file: string }>;
}

export async function loadLessons(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<LoadedLessons>> {
  const dir = lessonsDir(projectRoot, env);
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.startsWith('L-') && n.endsWith('.md')).sort();
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') {
      return ok({ lessons: [], bodies: new Map(), paths: new Map(), malformed: [] });
    }
    return err(Errors.internal('cannot read the lessons directory', { dir }, cause));
  }
  const lessons: ProtectedLesson[] = [];
  const bodies = new Map<string, string>();
  const paths = new Map<string, string>();
  const malformed: { id: string; file: string }[] = [];
  for (const name of names) {
    const file = path.join(dir, name);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch {
      malformed.push({ id: name, file: name });
      continue;
    }
    const fm = parseFrontMatter(text);
    const lesson = fm !== null ? lessonFromFrontMatter(fm) : null;
    if (lesson === null) {
      malformed.push({ id: name, file: name });
      continue;
    }
    if (fm !== null) {
      // The body after the closing '---': keep it for the correction line.
      const m = /^---\n.*?\n---\n([\s\S]*)$/s.exec(text);
      if (m !== null && m[1] !== undefined) bodies.set(lesson.id, m[1]);
    }
    lessons.push(lesson);
    paths.set(lesson.id, file);
  }
  return ok({ lessons, bodies, paths, malformed });
}

/**
 * The lessons that may be injected: status 'active' in the file AND a
 * matching human 'active' decision in the trail (forged-active
 * detection), severest first, then most-recurred, capped.
 */
export async function activeProtectedLessons(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<BriefLesson[]>> {
  const loaded = await loadLessons(projectRoot, env);
  if (!loaded.ok) return loaded;
  const trail = await verifiedDecisions(projectRoot, env);
  if (!trail.ok) return trail;
  const order: Record<LessonSeverity, number> = { high: 0, medium: 1, low: 2 };
  const active = loaded.value.lessons
    .filter((l) => {
      const decision = trail.value.get(l.id);
      return l.status === 'active' && decision !== undefined && decision.status === 'active' && decision.by === 'human';
    })
    .sort((a, b) => {
      const bySeverity = order[a.severity] - order[b.severity];
      if (bySeverity !== 0) return bySeverity;
      return b.recurrences - a.recurrences;
    });
  const out: BriefLesson[] = [];
  for (const lesson of active) {
    const body = loaded.value.bodies.get(lesson.id) ?? '';
    const summary = correctionLine(body);
    if (summary.length === 0) continue; // a lesson without a correction line has nothing to inject
    out.push({ id: lesson.id, severity: lesson.severity, summary });
    if (out.length >= 15) break;
  }
  return ok(out);
}

/** Ids marked active in their file without a human decision in the trail. */
export async function forgedActiveLessons(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<string[]>> {
  const loaded = await loadLessons(projectRoot, env);
  if (!loaded.ok) return loaded;
  const trail = await verifiedDecisions(projectRoot, env);
  if (!trail.ok) return trail;
  const forged = loaded.value.lessons
    .filter((l) => {
      const decision = trail.value.get(l.id);
      return l.status === 'active' && !(decision !== undefined && decision.status === 'active' && decision.by === 'human');
    })
    .map((l) => l.id);
  return ok(forged);
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

function rewriteField(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}:.*$`, 'm');
  if (re.test(text)) return text.replace(re, `${key}: ${value}`);
  return text.replace('\n---\n', `\n${key}: ${value}\n---\n`);
}

export interface NewLessonInput {
  readonly story: string;
  readonly target: LessonTarget;
  readonly severity: LessonSeverity;
  readonly title: string;
  readonly tags: readonly string[];
  readonly whatHappened: string;
  readonly rootCause: string;
  readonly correction: string;
  readonly encodingProposal: string;
  readonly evidence: string;
  readonly now?: Date;
}

/** Lesson file template: the five sections a human reviews before activating. */
function lessonTemplate(lesson: ProtectedLesson, input: NewLessonInput): string {
  return [
    '---',
    serializeFrontMatter(lesson),
    '---',
    `# ${lesson.title}`,
    '',
    '## What happened',
    input.whatHappened,
    '',
    '## Root cause',
    input.rootCause,
    '',
    '## Correction',
    input.correction,
    '',
    '## Encoding proposal',
    input.encodingProposal,
    '',
    '## Evidence',
    input.evidence,
    '',
  ].join('\n');
}

/**
 * Create a proposed lesson. The id is date-ordered (L-YYYYMMDD-NNN);
 * the body comes from the caller and is the agent's contribution —
 * the human reviews it before any activation.
 */
export async function createLesson(
  projectRoot: string,
  input: NewLessonInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<ProtectedLesson>> {
  const dir = lessonsDir(projectRoot, env);
  const now = input.now ?? new Date();
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  let n = 1;
  let id = `L-${day}-${String(n).padStart(3, '0')}`;
  const existing = await loadLessons(projectRoot, env);
  if (!existing.ok) return existing;
  while (existing.value.lessons.some((l) => l.id === id) || existing.value.paths.has(id)) {
    n += 1;
    if (n > 999) return err(Errors.contractInvalid('more than 999 lessons created on one day', { day }));
    id = `L-${day}-${String(n).padStart(3, '0')}`;
  }
  const lesson = ProtectedLessonSchema.parse({
    schemaVersion: 1,
    id,
    title: input.title,
    story: input.story,
    target: input.target,
    severity: input.severity,
    status: 'proposed',
    recurrences: 1,
    createdAt: now.toISOString(),
    lastSeen: now.toISOString(),
    tags: [...input.tags],
  });
  const slug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const file = path.join(dir, `${id}-${slug || 'lesson'}.md`);
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, lessonTemplate(lesson, input), 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot write the lesson file', { file }, cause));
  }
  return ok(lesson);
}

/** Record that the same mistake was seen again (agent-callable). */
export async function recordRecurrence(
  projectRoot: string,
  id: string,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date(),
): Promise<Result<ProtectedLesson>> {
  const loaded = await loadLessons(projectRoot, env);
  if (!loaded.ok) return loaded;
  const file = loaded.value.paths.get(id);
  const lesson = loaded.value.lessons.find((l) => l.id === id);
  if (file === undefined || lesson === undefined) {
    return err(Errors.contractInvalid('no lesson has that id', { id }));
  }
  const next: ProtectedLesson = {
    ...lesson,
    recurrences: lesson.recurrences + 1,
    lastSeen: now.toISOString(),
  };
  try {
    const text = await fs.readFile(file, 'utf8');
    await fs.writeFile(file, rewriteField(rewriteField(text, 'recurrences', String(next.recurrences)), 'lastSeen', next.lastSeen), 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot update the lesson file', { id }, cause));
  }
  return ok(next);
}

export interface TransitionInput {
  readonly id: string;
  readonly to: LessonStatus;
  /** The DECLARED actor; anything but human is refused (ADR-0021). */
  readonly actor: { kind: 'human' } | { kind: 'agent'; host: string } | { kind: 'kit' };
  readonly by: string;
  readonly encodedRef?: string;
  readonly reason?: string;
  readonly now?: Date;
}

const ALLOWED: Record<string, ReadonlyArray<LessonStatus>> = {
  active: ['proposed'],
  encoded: ['active'],
  rejected: ['proposed', 'active'],
};

/**
 * The ONLY status change: human-only, trail-first, journaled. The
 * decision is appended to decisions.jsonl, then the file is rewritten,
 * then the transition is journaled. A journal failure after the write
 * reports "not audited", exactly like the graduation store.
 */
export async function transitionLesson(
  projectRoot: string,
  input: TransitionInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<ProtectedLesson>> {
  if (input.actor.kind !== 'human') {
    return err(
      Errors.contractInvalid('HUMAN_ONLY: lesson transitions are a human decision (ADR-0038); the invocation is declared as an agent', {
        id: input.id,
        to: input.to,
      }),
    );
  }
  const allowedFrom = ALLOWED[input.to];
  if (allowedFrom === undefined) {
    return err(Errors.contractInvalid(`'${input.to}' is not a transition target`, { id: input.id }));
  }
  const loaded = await loadLessons(projectRoot, env);
  if (!loaded.ok) return loaded;
  const lesson = loaded.value.lessons.find((l) => l.id === input.id);
  const file = loaded.value.paths.get(input.id);
  if (lesson === undefined || file === undefined) {
    return err(Errors.contractInvalid('no lesson has that id', { id: input.id }));
  }
  if (!allowedFrom.includes(lesson.status)) {
    return err(
      Errors.contractInvalid(`lesson is '${lesson.status}'; ${input.to} needs ${allowedFrom.join(' or ')}`, { id: input.id }),
    );
  }
  if (input.to === 'encoded' && (input.encodedRef ?? '').length === 0) {
    return err(Errors.contractInvalid('encoding a lesson needs --ref <the artifact that now carries it>', { id: input.id }));
  }
  const now = (input.now ?? new Date()).toISOString();

  // 1. Trail first: the decision is the proof; the file is the claim.
  const decision: LessonDecision = { id: input.id, status: input.to, by: 'human', at: now };
  try {
    await fs.mkdir(path.dirname(decisionsPath(projectRoot, env)), { recursive: true });
    await fs.appendFile(decisionsPath(projectRoot, env), `${JSON.stringify(decision)}\n`, 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot append to the decisions trail; nothing was changed', { id: input.id }, cause));
  }

  // 2. Rewrite the file.
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    return err(Errors.internal('the decision is recorded but the lesson file is unreadable; re-run after fixing it', { id: input.id }, cause));
  }
  let updated = rewriteField(text, 'status', input.to);
  updated = rewriteField(updated, 'decidedBy', input.by);
  updated = rewriteField(updated, 'decidedAt', now);
  if (input.to === 'encoded' && input.encodedRef !== undefined) {
    updated = rewriteField(updated, 'encodedRef', input.encodedRef);
  }
  if (input.to === 'rejected' && input.reason !== undefined) {
    updated = rewriteField(updated, 'rejectReason', input.reason);
  }
  try {
    await fs.writeFile(file, updated, 'utf8');
  } catch (cause) {
    return err(Errors.internal('the decision is recorded but the lesson file was not rewritten; re-run after fixing it', { id: input.id }, cause));
  }

  // 3. Journal the transition (audit); a failure does not undo it.
  const journaled = await appendJournalEvent(projectRoot, {
    featureId: LESSON_JOURNAL_CHAIN,
    kind: input.to === 'active' ? 'lesson.activated' : input.to === 'encoded' ? 'lesson.encoded' : 'lesson.rejected',
    actor: { kind: 'human' },
    payload: {
      lessonId: input.id,
      from: lesson.status,
      to: input.to,
      by: input.by,
      ...(input.encodedRef !== undefined ? { encodedRef: input.encodedRef } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
    },
  });
  if (!journaled.ok) {
    return err(Errors.internal(`${input.id} moved to ${input.to} but the transition is not journaled: ${journaled.error.message}`, { id: input.id }));
  }

  return ok(
    ProtectedLessonSchema.parse({
      ...lesson,
      status: input.to,
      decidedBy: input.by,
      decidedAt: now,
      ...(input.to === 'encoded' && input.encodedRef !== undefined ? { encodedRef: input.encodedRef } : {}),
      ...(input.to === 'rejected' && input.reason !== undefined ? { rejectReason: input.reason } : {}),
    }),
  );
}
