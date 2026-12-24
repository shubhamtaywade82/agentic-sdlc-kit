// packages/core/src/work/component-task.ts
//
// Universal work orchestration — bounded component tasks (D5-EXE-01).

import type { ComponentTask, ComponentTaskPlan } from '@agentic-sdlc-kit/contracts';
import { componentTaskPlanSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

/**
 * Topologically order component tasks so dependencies come first.
 * Detects cycles and returns an error.
 */
export function planComponentTasks(tasks: readonly ComponentTask[]): Result<ComponentTaskPlan> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: ComponentTask[] = [];

  function visit(id: string): boolean {
    if (visited.has(id)) return true;
    if (visiting.has(id)) return false; // cycle
    const task = byId.get(id);
    if (!task) return true;
    visiting.add(id);
    for (const dep of task.dependencies) {
      if (!visit(dep)) return false;
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(task);
    return true;
  }

  for (const t of tasks) {
    if (!visit(t.id)) {
      return {
        ok: false,
        error: Errors.contractInvalid(`cycle detected in component task dependencies`),
      };
    }
  }

  const candidate: ComponentTaskPlan = { schemaVersion: 1, tasks: ordered, limitations: [] };
  const parsed = componentTaskPlanSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      error: Errors.contractInvalid(`component task plan invalid: ${parsed.error.message}`),
    };
  }
  return { ok: true, value: parsed.data };
}

export interface StalePreconditionInput {
  readonly task: ComponentTask;
  readonly currentHeadSha: string;
  readonly currentTreeFingerprint: string;
}

/**
 * Returns true when the task's precondition digest no longer matches the
 * current repository state (stale precondition → refuse).
 */
export function isStalePrecondition(input: StalePreconditionInput): boolean {
  const expected = `${input.currentHeadSha}:${input.currentTreeFingerprint}`;
  return input.task.preconditionDigest !== expected;
}

/**
 * Build a precondition digest string from head + fingerprint.
 */
export function preconditionDigest(headSha: string, treeFingerprint: string): string {
  return `${headSha}:${treeFingerprint}`;
}
