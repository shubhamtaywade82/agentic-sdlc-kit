// packages/core/src/workflows/feature-workflow/gates.ts
//
// Refusal gates shared by the phase drivers and the finalize gate: criteria-lock and control-pin
// drift, SPEC §9.4 freshness of completed tasks, and the test-strength audit (ADR-0022).

import { evaluateStrengthGate, type ImplementationPlan, type Result, type StrengthEvidence } from '@agentic-sdlc-kit/contracts';
import { diffFingerprint } from '../evidence-binding.js';
import { enforceControlPins } from '../../planning/control-pins.js';
import { enforceCriteriaLock } from '../../planning/criteria-lock.js';
import type { FeatureRunState, TaskRunState } from '../tdd-run-store.js';

/**
 * Criteria lock (PORT-1, ADR-0033) then control pins (B-01). A drifted plan, spec or profile
 * refuses; null means both hold. Shared by every phase and by finalize.
 */
export async function checkLockAndPins(
  projectRoot: string,
  featureId: string,
  plan: ImplementationPlan,
): Promise<Result<never> | null> {
  const lockCheck = await enforceCriteriaLock(projectRoot, featureId, plan);
  if (!lockCheck.ok) return lockCheck;
  const pinCheck = await enforceControlPins(projectRoot, featureId);
  if (!pinCheck.ok) return pinCheck;
  return null;
}

/**
 * SPEC §9.4: a completed task's final passing check must match the
 * current content of its relevant files. A record without a binding
 * (pre-T1.4) cannot prove freshness and is stale for completion; it is
 * refused, never rewritten.
 */
export async function findStaleTasks(
  projectRoot: string,
  plan: ImplementationPlan,
  state: FeatureRunState,
  executionOrder: readonly string[],
): Promise<Result<readonly string[]>> {
  const stale: string[] = [];
  for (const id of executionOrder) {
    const records = state.tasks[id]?.records ?? [];
    const final = [...records].reverse().find((r) => r.phase === 'refactor' && r.status === 'passed');
    if (!final || final.diffFingerprint === undefined) {
      stale.push(id);
      continue;
    }
    const taskDef = plan.tasks.find((t) => t.id === id);
    const current = await diffFingerprint(projectRoot, taskDef?.likelyFiles ?? []);
    if (!current.ok) return current;
    if (current.value !== final.diffFingerprint) stale.push(id);
  }
  return { ok: true, value: stale };
}

/**
 * Audit the strength gate for finalize (ADR-0022). Returns the failing
 * tasks when `gateMode: enforce` and any completed task's latest
 * strength evidence does not clear the threshold (or is missing /
 * incomplete — an unknown score must not certify). In `warn` mode this
 * never blocks; gaps are visible via `kit feature <id> status`.
 */
export function auditStrengthEvidence(
  tasks: readonly TaskRunState[],
  settings: { threshold: number; gateMode: 'warn' | 'enforce' },
): { blocking: readonly TaskRunState[]; warnings: readonly string[] } {
  if (settings.gateMode !== 'enforce') {
    const warnings = tasks
      .filter((t) => t.phase === 'completed')
      .map((t) => {
        const latest = latestStrengthOf(t);
        if (latest === undefined) return `${t.taskId}: no strength evidence recorded (warn)`;
        return `${t.taskId}: ${latest.summary} (warn)`;
      });
    return { blocking: [], warnings };
  }
  const blocking = tasks.filter((t) => {
    if (t.phase !== 'completed') return false; // chain gate covers these
    const latest = latestStrengthOf(t);
    if (latest === undefined) return true; // required but never measured
    return evaluateStrengthGate(latest, 'enforce').block;
  });
  return {
    blocking,
    warnings: blocking.map(
      (t) =>
        `${t.taskId}: strength gate not cleared — ` +
        (latestStrengthOf(t)?.summary ?? 'no strength evidence recorded'),
    ),
  };
}

/** Latest strength evidence of a task from its persisted records. */
export function latestStrengthOf(task: TaskRunState): StrengthEvidence | undefined {
  for (let i = task.records.length - 1; i >= 0; i--) {
    const s = task.records[i]?.strength;
    if (s !== undefined) return s;
  }
  return undefined;
}
