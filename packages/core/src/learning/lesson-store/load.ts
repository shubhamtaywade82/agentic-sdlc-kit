// packages/core/src/learning/lesson-store/load.ts
//
// Reading the lesson directory. A lessons directory that cannot be read is an
// error, except ENOENT (no lessons yet — the ordinary empty state). A single
// malformed lesson file is reported in `malformed`, never silently dropped.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, err, ok, type ProtectedLesson, type Result } from '@agentic-sdlc-kit/contracts';
import { bodyAfterFrontMatter, lessonFromFrontMatter, parseFrontMatter } from './front-matter.js';
import { lessonsDir } from './paths.js';

export interface LoadedLessons {
  readonly lessons: ProtectedLesson[];
  /** Bodies keyed by lesson id (for the correction line). */
  readonly bodies: Map<string, string>;
  /** Paths keyed by lesson id (for transitions). */
  readonly paths: Map<string, string>;
  /** Ids of files that did not parse, with the file name. */
  readonly malformed: ReadonlyArray<{ id: string; file: string }>;
}

interface ReadLesson {
  readonly lesson: ProtectedLesson;
  readonly body: string | undefined;
}

/** The lesson file names in the directory, sorted. An absent directory is the empty state. */
async function lessonFileNames(dir: string): Promise<Result<string[]>> {
  try {
    return ok((await fs.readdir(dir)).filter((n) => n.startsWith('L-') && n.endsWith('.md')).sort());
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the lessons directory', { dir }, cause));
  }
}

/** One lesson file, or undefined when it cannot be read or its front matter does not validate. */
async function readLessonFile(file: string): Promise<ReadLesson | undefined> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    return undefined;
  }
  const fm = parseFrontMatter(text);
  const lesson = fm !== null ? lessonFromFrontMatter(fm) : null;
  if (lesson === null) return undefined;
  return { lesson, body: bodyAfterFrontMatter(text) };
}

export async function loadLessons(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<LoadedLessons>> {
  const dir = lessonsDir(projectRoot, env);
  const names = await lessonFileNames(dir);
  if (!names.ok) return names;
  const lessons: ProtectedLesson[] = [];
  const bodies = new Map<string, string>();
  const paths = new Map<string, string>();
  const malformed: { id: string; file: string }[] = [];
  for (const name of names.value) {
    const file = path.join(dir, name);
    const read = await readLessonFile(file);
    if (read === undefined) {
      malformed.push({ id: name, file: name });
      continue;
    }
    if (read.body !== undefined) bodies.set(read.lesson.id, read.body);
    lessons.push(read.lesson);
    paths.set(read.lesson.id, file);
  }
  return ok({ lessons, bodies, paths, malformed });
}
