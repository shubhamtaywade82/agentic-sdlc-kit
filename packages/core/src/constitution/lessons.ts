// packages/core/src/constitution/lessons.ts
//
// Retrieves the engineering rules that apply to a task's planned files, as
// advisory lessons for `kit next` (ADR-0021 §4, ADR-0023 §3). Lessons are
// guidance: they never authorize or waive anything.

import {
  Errors,
  err,
  ok,
  type LessonRef,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { profileStacks } from './profile-stacks.js';
import { loadRules } from './rule-loader.js';
import { resolveRules } from './rule-resolver.js';

/** Bounds the advisory payload a host receives per task. */
export const MAX_TASK_LESSONS = 10;

/**
 * Applicable rules for the given files, as LessonRefs. An invalid constitution
 * is an error, not an empty list: hiding guidance from the agent must never
 * happen silently.
 */
export async function constitutionLessons(
  projectRoot: string,
  files: readonly string[],
): Promise<Result<LessonRef[]>> {
  if (files.length === 0) return ok([]);
  const loaded = await loadRules(projectRoot);
  if (!loaded.ok) return loaded;
  if (!loaded.value.rulesDirPresent) return ok([]);
  const stacks = await profileStacks(projectRoot);
  const resolved = resolveRules(loaded.value.rules.map((l) => l.rule), { files, stacks });
  if (!resolved.ok) {
    return err(Errors.contractInvalid(resolved.error.message, resolved.error.details));
  }
  return ok(
    resolved.value.slice(0, MAX_TASK_LESSONS).map((r) => ({
      lessonId: r.rule.id,
      summary: r.rule.statement,
      advisory: true as const,
    })),
  );
}
