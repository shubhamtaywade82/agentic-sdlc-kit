// packages/core/src/learning/lesson-store/create.ts
//
// Creating a proposed lesson. The body is the agent's contribution; the human
// reviews it before any activation. Status is never set here: a new lesson is
// always 'proposed'.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  ProtectedLessonSchema,
  err,
  ok,
  type LessonSeverity,
  type LessonTarget,
  type ProtectedLesson,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { serializeFrontMatter } from './front-matter.js';
import { loadLessons } from './load.js';
import { lessonsDir } from './paths.js';

const MAX_LESSONS_PER_DAY = 999;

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
 * The next free date-ordered id (L-YYYYMMDD-NNN). An id already on disk is
 * taken, rejected lessons included, so an id is never reused.
 */
async function allocateLessonId(projectRoot: string, now: Date, env: NodeJS.ProcessEnv): Promise<Result<string>> {
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const existing = await loadLessons(projectRoot, env);
  if (!existing.ok) return existing;
  for (let n = 1; n <= MAX_LESSONS_PER_DAY; n += 1) {
    const id = `L-${day}-${String(n).padStart(3, '0')}`;
    if (!existing.value.lessons.some((l) => l.id === id) && !existing.value.paths.has(id)) return ok(id);
  }
  return err(Errors.contractInvalid('more than 999 lessons created on one day', { day }));
}

/** The file-name slug: lower-case words joined by '-', at most 40 characters. */
function slugOf(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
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
  const id = await allocateLessonId(projectRoot, now, env);
  if (!id.ok) return id;
  const lesson = ProtectedLessonSchema.parse({
    schemaVersion: 1,
    id: id.value,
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
  const file = path.join(dir, `${id.value}-${slugOf(input.title) || 'lesson'}.md`);
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, lessonTemplate(lesson, input), 'utf8');
  } catch (cause) {
    return err(Errors.internal('cannot write the lesson file', { file }, cause));
  }
  return ok(lesson);
}
