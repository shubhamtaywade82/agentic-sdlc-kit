// G-PLAN / POL-12 — the ownership map over a plan.
//
// Cycles are rejected by the DAG; independent tasks sharing a write
// path are rejected here; dependent tasks may share (their writes are
// serialized by the dependency chain). The conflict report names the
// path and both owners so the planner can fix the plan, not guess.

import { describe, expect, it } from 'vitest';
import type { ImplementationPlan } from '@agentic-sdlc-kit/contracts';
import { topologicalSort } from './dag.js';
import { computeOwnership, findOwnershipConflicts, findWorktreeOwnership } from './ownership.js';
import { validatePlan } from './validator.js';

function plan(
  tasks: ReadonlyArray<{ id: string; files: string[]; deps?: string[] }>,
): ImplementationPlan {
  const edges = tasks.flatMap((t) =>
    (t.deps ?? []).map((dep) => ({ from: dep, to: t.id, reason: 'orders the work' })),
  );
  return {
    featureId: 'FEATURE-001',
    tasks: tasks.map((t) => ({
      id: t.id,
      description: `Implement ${t.id}`,
      acceptanceCriteria: [`${t.id} works`],
      verification: { command: ['node', 'check.js'], expectedStatus: 'passed' },
      dependencies: t.deps ?? [],
      likelyFiles: t.files,
      estimatedScope: 's',
      risk: 'low',
    })),
    edges,
    verticalSlices: [],
  };
}

describe('ownership map', () => {
  it('maps each task to its normalized likelyFiles, deduplicated', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/a.ts', './src//a.ts', 'src\\b.ts'] },
      { id: 'TASK-002', files: [] },
    ]);
    const ownership = computeOwnership(p);
    expect(ownership['TASK-001']).toEqual(['src/a.ts', 'src/b.ts']);
    expect(ownership['TASK-002']).toEqual([]);
  });
});

describe('conflict detection (POL-12)', () => {
  it('rejects independent tasks that own the same path', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts', 'src/b.ts'] },
    ]);
    const conflicts = findOwnershipConflicts(p);
    expect(conflicts).toEqual([{ path: 'src/shared.ts', owners: ['TASK-001', 'TASK-002'] }]);
  });

  it('allows dependent tasks to share a path (writes are serialized)', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'], deps: ['TASK-001'] },
    ]);
    expect(findOwnershipConflicts(p)).toEqual([]);
  });

  it('allows sharing anywhere along a dependency chain', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/x.ts'], deps: ['TASK-001'] },
      { id: 'TASK-003', files: ['src/shared.ts'], deps: ['TASK-002'] },
    ]);
    expect(findOwnershipConflicts(p)).toEqual([]);
  });

  it('flags a conflict only between the independent pair of a chain', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'], deps: ['TASK-001'] },
      { id: 'TASK-003', files: ['src/shared.ts'] },
    ]);
    const conflicts = findOwnershipConflicts(p);
    // C conflicts with both A and B (no path orders C against either).
    expect(conflicts).toHaveLength(2);
    expect(conflicts.map((c) => c.owners.join('|')).sort()).toEqual(['TASK-001|TASK-003', 'TASK-002|TASK-003']);
  });

  it('reports every conflicted path and owner pair', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/one.ts', 'src/two.ts'] },
      { id: 'TASK-002', files: ['src/one.ts'] },
      { id: 'TASK-003', files: ['src/two.ts', 'src/three.ts'] },
    ]);
    const conflicts = findOwnershipConflicts(p).map((c) => `${c.path}:${c.owners.join('|')}`).sort();
    expect(conflicts).toEqual(['src/one.ts:TASK-001|TASK-002', 'src/two.ts:TASK-001|TASK-003']);
  });
});

describe('DAG legality still holds (G-PLAN first clause)', () => {
  it('rejects a cyclic plan', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/a.ts'], deps: ['TASK-002'] },
      { id: 'TASK-002', files: ['src/b.ts'], deps: ['TASK-001'] },
    ]);
    const edges = p.tasks.flatMap((t) => t.dependencies.map((dep) => ({ from: dep, to: t.id })));
    expect(topologicalSort(p.tasks, edges).ok).toBe(false);
  });

  it('accepts an acyclic plan', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/a.ts'] },
      { id: 'TASK-002', files: ['src/b.ts'], deps: ['TASK-001'] },
    ]);
    const edges = p.tasks.flatMap((t) => t.dependencies.map((dep) => ({ from: dep, to: t.id })));
    expect(topologicalSort(p.tasks, edges).ok).toBe(true);
  });
});

describe('plan validation enforces the ownership gate (G-PLAN, POL-12)', () => {
  it('refuses a plan whose independent tasks share a write path', () => {
    const result = validatePlan(plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'] },
    ]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toContain('POL-12');
      expect(result.error.message).toContain('src/shared.ts');
      expect(result.error.message).toContain('TASK-001 & TASK-002');
    }
  });

  it('accepts a plan whose sharing is dependency-serialized', () => {
    const result = validatePlan(plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'], deps: ['TASK-001'] },
    ]));
    expect(result.ok).toBe(true);
  });

  it('accepts a plan with disjoint ownership', () => {
    const result = validatePlan(plan([
      { id: 'TASK-001', files: ['src/a.ts'] },
      { id: 'TASK-002', files: ['src/b.ts'] },
    ]));
    expect(result.ok).toBe(true);
  });
});

describe('worktree-aware ownership (T3.3k)', () => {
  it('treats unassigned tasks as sharing the main worktree (hard conflict)', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'] },
    ]);
    const report = findWorktreeOwnership(p);
    expect(report.conflicts).toEqual([{ path: 'src/shared.ts', owners: ['TASK-001', 'TASK-002'] }]);
    expect(report.integrationConflicts).toEqual([]);
  });

  it('classifies different-worktree overlap as an integration conflict, not a hard conflict', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'] },
    ]);
    const report = findWorktreeOwnership(p, { 'TASK-001': 'wt-a', 'TASK-002': 'wt-b' });
    expect(report.conflicts).toEqual([]);
    expect(report.integrationConflicts).toEqual([
      { path: 'src/shared.ts', owners: ['TASK-001', 'TASK-002'], worktrees: ['wt-a', 'wt-b'] },
    ]);
  });

  it('splits mixed assignments per pair', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'] },
      { id: 'TASK-003', files: ['src/shared.ts'] },
    ]);
    const report = findWorktreeOwnership(p, { 'TASK-003': 'wt-c' });
    expect(report.conflicts.map((c) => c.owners.join('|'))).toEqual(['TASK-001|TASK-002']);
    expect(report.integrationConflicts.map((c) => c.owners.join('|')).sort()).toEqual([
      'TASK-001|TASK-003',
      'TASK-002|TASK-003',
    ]);
  });

  it('never flags dependency-serialized sharing, whatever the worktrees', () => {
    const p = plan([
      { id: 'TASK-001', files: ['src/shared.ts'] },
      { id: 'TASK-002', files: ['src/shared.ts'], deps: ['TASK-001'] },
    ]);
    const report = findWorktreeOwnership(p, { 'TASK-001': 'wt-a', 'TASK-002': 'wt-b' });
    expect(report.conflicts).toEqual([]);
    expect(report.integrationConflicts).toEqual([]);
  });
});
