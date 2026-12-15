// packages/core/src/planning/ownership.ts
//
// G-PLAN / POL-12 — the write-ownership map over a plan.
//
// Each task owns the paths its `likelyFiles` declare. Two tasks own a
// path concurrently exactly when neither is a DAG ancestor of the
// other: a dependency chain serializes writes, so sharing between
// dependent tasks is legal; sharing between independent tasks is the
// conflict POL-12 denies.

import type { ImplementationPlan } from '@agentic-sdlc-kit/contracts';

export interface OwnershipConflict {
  readonly path: string;
  /** The two independent owners, in plan task order. */
  readonly owners: readonly [string, string];
}

/** Repo-relative POSIX path with `.`/`//`/`\` noise removed. */
function normalizePath(raw: string): string {
  const posix = raw.replaceAll('\\', '/').replace(/^\.\//, '');
  return posix.split('/').filter((s) => s !== '' && s !== '.').join('/');
}

/** Task → its owned, normalized repo-relative paths. */
export function computeOwnership(plan: ImplementationPlan): Record<string, string[]> {
  const ownership: Record<string, string[]> = {};
  for (const task of plan.tasks) {
    const seen = new Set<string>();
    for (const raw of task.likelyFiles) {
      seen.add(normalizePath(raw));
    }
    ownership[task.id] = [...seen];
  }
  return ownership;
}

/** Every task id reachable by following dependencies from `id`. */
function ancestorsOf(plan: ImplementationPlan): Map<string, Set<string>> {
  const deps = new Map<string, ReadonlyArray<string>>(
    plan.tasks.map((t) => [t.id, t.dependencies]),
  );
  const cache = new Map<string, Set<string>>();
  const collect = (id: string, seen: Set<string>): Set<string> => {
    for (const dep of deps.get(id) ?? []) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      for (const higher of collect(dep, seen)) seen.add(higher);
    }
    return seen;
  };
  for (const task of plan.tasks) {
    cache.set(task.id, collect(task.id, new Set()));
  }
  return cache;
}

/** Every pair of independent tasks sharing a path, in plan task order. */
function sharedIndependentPairs(plan: ImplementationPlan): OwnershipConflict[] {
  const ownership = computeOwnership(plan);
  const ancestors = ancestorsOf(plan);

  const byPath = new Map<string, string[]>();
  for (const [taskId, paths] of Object.entries(ownership)) {
    for (const path of paths) {
      const owners = byPath.get(path) ?? [];
      owners.push(taskId);
      byPath.set(path, owners);
    }
  }

  const conflicts: OwnershipConflict[] = [];
  for (const [path, owners] of byPath) {
    if (owners.length < 2) continue;
    for (let i = 0; i < owners.length; i++) {
      for (let j = i + 1; j < owners.length; j++) {
        const a = owners[i]!;
        const b = owners[j]!;
        const ordered =
          (ancestors.get(a)?.has(b) ?? false) || (ancestors.get(b)?.has(a) ?? false);
        if (!ordered) conflicts.push({ path, owners: [a, b] });
      }
    }
  }
  return conflicts;
}

/**
 * Paths owned concurrently by independent tasks. A shared path between
 * tasks ordered by a dependency chain is serialized, never concurrent.
 */
export function findOwnershipConflicts(plan: ImplementationPlan): OwnershipConflict[] {
  return sharedIndependentPairs(plan);
}

/** Task id → worktree id. Unassigned tasks share the `main` worktree. */
export type WorktreeAssignments = Readonly<Record<string, string>>;

export interface IntegrationConflict {
  readonly path: string;
  readonly owners: readonly [string, string];
  readonly worktrees: readonly [string, string];
}

export interface WorktreeOwnershipReport {
  readonly conflicts: readonly OwnershipConflict[];
  readonly integrationConflicts: readonly IntegrationConflict[];
}

/**
 * Worktree-aware classification of independent overlaps (T3.3k). Same
 * worktree (the default `main`) is a hard POL-12 conflict; different
 * worktrees isolate execution, so the overlap becomes an integration
 * conflict for the single integration owner to reconcile (§7.4).
 */
export function findWorktreeOwnership(
  plan: ImplementationPlan,
  assignments: WorktreeAssignments = {},
): WorktreeOwnershipReport {
  const conflicts: OwnershipConflict[] = [];
  const integrationConflicts: IntegrationConflict[] = [];
  for (const pair of sharedIndependentPairs(plan)) {
    const [a, b] = pair.owners;
    const worktrees: readonly [string, string] = [
      assignments[a] ?? 'main',
      assignments[b] ?? 'main',
    ];
    if (worktrees[0] === worktrees[1]) conflicts.push(pair);
    else integrationConflicts.push({ ...pair, worktrees });
  }
  return { conflicts, integrationConflicts };
}
