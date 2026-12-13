// packages/core/src/planning/criteria-lock/drift.ts
//
// Drift between a lock and the current plan, and its human rendering. Pure:
// callers decide what to do with the list.

import type { CriteriaDrift, CriteriaLock, ImplementationPlan } from '@agentic-sdlc-kit/contracts';
import { criteriaHashOf } from './model.js';

/**
 * Drift between a lock and the current plan. Pure — callers decide what
 * to do with the list. Empty when the plan still matches its lock.
 */
export function driftBetween(lock: CriteriaLock, plan: ImplementationPlan): CriteriaDrift[] {
  const drift: CriteriaDrift[] = [];
  const locked = new Map(lock.entries.map((e) => [e.taskId, e] as const));
  const planned = new Set(plan.tasks.map((t) => t.id));

  for (const entry of lock.entries) {
    if (!planned.has(entry.taskId)) {
      drift.push({ taskId: entry.taskId, kind: 'task-removed' });
    }
  }
  for (const task of plan.tasks) {
    const entry = locked.get(task.id);
    if (entry === undefined) {
      drift.push({ taskId: task.id, kind: 'task-added' });
      continue;
    }
    if (entry.criteriaHash !== criteriaHashOf(task.acceptanceCriteria)) {
      drift.push({ taskId: task.id, kind: 'criteria-changed' });
    }
  }
  return drift;
}

/** One human-readable line per drift, for refusal and preview output. */
export function describeCriteriaDrift(d: CriteriaDrift): string {
  switch (d.kind) {
    case 'criteria-changed':
      return `${d.taskId}: acceptance criteria changed since the run locked them`;
    case 'task-added':
      return `${d.taskId}: task added after the run's gate set was locked`;
    case 'task-removed':
      return `${d.taskId}: locked task removed from the plan`;
  }
}

/**
 * Line-rendered criteria diff for a task (human preview; never journaled —
 * payloads stay bounded). `- ` marks criteria that left, `+ ` criteria
 * that arrived.
 */
export function criteriaDiffLines(
  taskId: string,
  oldCriteria: readonly string[],
  newCriteria: readonly string[],
): string[] {
  const lines = [`${taskId}:`];
  for (const c of oldCriteria) if (!newCriteria.includes(c)) lines.push(`  - ${c}`);
  for (const c of newCriteria) if (!oldCriteria.includes(c)) lines.push(`  + ${c}`);
  if (lines.length === 1) lines.push('  (order changed)');
  return lines;
}

/**
 * Full drift report for a human: one line per drift kind, plus the
 * criteria diff for every `criteria-changed` task.
 */
export function criteriaDriftReport(lock: CriteriaLock, plan: ImplementationPlan): string[] {
  const lines: string[] = [];
  for (const d of driftBetween(lock, plan)) {
    lines.push(`  ${describeCriteriaDrift(d)}`);
    if (d.kind === 'criteria-changed') {
      const entry = lock.entries.find((e) => e.taskId === d.taskId);
      const task = plan.tasks.find((t) => t.id === d.taskId);
      if (entry && task) {
        lines.push(...criteriaDiffLines(`    ${d.taskId}`, entry.criteria, task.acceptanceCriteria));
      }
    }
  }
  return lines;
}
