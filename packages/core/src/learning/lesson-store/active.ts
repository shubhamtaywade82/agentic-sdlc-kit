// packages/core/src/learning/lesson-store/active.ts
//
// What a session may see (activeProtectedLessons) and what must be reported
// as forged (forgedActiveLessons). Both use the same trust predicate, so an
// 'active' file is either injected or reported, never both and never neither.

import { ok, type BriefLesson, type LessonSeverity, type ProtectedLesson, type Result } from '@agentic-sdlc-kit/contracts';
import { correctionLine } from './correction.js';
import { loadLessons } from './load.js';
import { hasHumanActivation, verifiedDecisions } from './trail.js';

const SEVERITY_ORDER: Record<LessonSeverity, number> = { high: 0, medium: 1, low: 2 };
const MAX_INJECTED = 15;

/** Severest first, then most-recurred. */
function bySeverityThenRecurrence(a: ProtectedLesson, b: ProtectedLesson): number {
  const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  if (bySeverity !== 0) return bySeverity;
  return b.recurrences - a.recurrences;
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
  const active = loaded.value.lessons
    .filter((l) => l.status === 'active' && hasHumanActivation(trail.value, l.id))
    .sort(bySeverityThenRecurrence);
  const out: BriefLesson[] = [];
  for (const lesson of active) {
    // A lesson without a correction line has nothing to inject.
    const summary = correctionLine(loaded.value.bodies.get(lesson.id) ?? '');
    if (summary.length === 0) continue;
    out.push({ id: lesson.id, severity: lesson.severity, summary });
    if (out.length >= MAX_INJECTED) break;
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
    .filter((l) => l.status === 'active' && !hasHumanActivation(trail.value, l.id))
    .map((l) => l.id);
  return ok(forged);
}
