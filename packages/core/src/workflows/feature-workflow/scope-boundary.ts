// packages/core/src/workflows/feature-workflow/scope-boundary.ts
//
// Completion gate: a run may change only the files its plan names.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Errors, type ImplementationPlan, type Result } from '@agentic-sdlc-kit/contracts';
import { changedWorkingTreePaths } from '../../work/tree-digest.js';
import { kitStateRoot } from '../state-root.js';

interface BaselineExistingPaths {
  readonly present: boolean;
  readonly paths: ReadonlySet<string>;
}

async function baselineExistingPaths(projectRoot: string): Promise<BaselineExistingPaths> {
  const target = path.join(kitStateRoot(projectRoot), 'state', 'work-readonly-baseline.json');
  try {
    const raw = JSON.parse(await fs.readFile(target, 'utf8')) as {
      workingTree?: { changes?: { path?: string }[] };
    };
    const changes = raw?.workingTree?.changes;
    if (Array.isArray(changes)) {
      return {
        present: true,
        paths: new Set(
          changes.map((c) => c?.path).filter((p): p is string => typeof p === 'string'),
        ),
      };
    }
    return { present: true, paths: new Set() };
  } catch {
    // No baseline (or unreadable): scope cannot distinguish developer changes.
  }
  return { present: false, paths: new Set() };
}

/** Refuses changes outside the plan's likelyFiles that the read-only baseline did not already record. */
export async function refuseScopeBoundary(
  featureId: string,
  projectRoot: string,
  plan: ImplementationPlan,
): Promise<Result<never> | null> {
  const allowed = new Set<string>();
  for (const task of plan.tasks ?? []) for (const file of task.likelyFiles ?? []) allowed.add(file);
  if (allowed.size === 0) return null;

  const changed = await changedWorkingTreePaths(projectRoot);
  if (!changed.ok) return null;

  const baseline = await baselineExistingPaths(projectRoot);
  if (!baseline.present) return null;
  const existing = baseline.paths;
  const isExcluded = (p: string) =>
    ['.ai-kit/state/', '.ai-kit/journal/', '.ai-kit/reports/', '.ai-kit/worktrees/'].some(
      (prefix) => p.startsWith(prefix),
    ) || p.endsWith('criteria-lock.json');
  const outOfScope = changed.value.filter(
    (p) => !isExcluded(p) && !existing.has(p) && !allowed.has(p),
  );
  if (outOfScope.length === 0) return null;
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Scope boundary refused completion for ${featureId}: changes outside the planned likelyFiles ` +
        `[${outOfScope.join(', ')}] (allowed: ${[...allowed].join(', ')}). ` +
        `Keep the repair bounded to the diagnosed defect, or update the plan's likelyFiles.`,
    ),
  };
}
