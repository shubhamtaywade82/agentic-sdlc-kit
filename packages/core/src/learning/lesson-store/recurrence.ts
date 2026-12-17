// packages/core/src/learning/lesson-store/recurrence.ts
//
// Recording that the same mistake was seen again. Agent-callable: it changes
// only the recurrence count and the last-seen time, never the status.

import { promises as fs } from 'node:fs';
import { Errors, err, ok, type ProtectedLesson, type Result } from '@agentic-sdlc-kit/contracts';
import { rewriteField } from './front-matter.js';
import { loadLessons } from './load.js';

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
