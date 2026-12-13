// packages/core/src/dashboard/task-snapshot.ts
//
// The per-task section of a run: plan order and dependencies, each task's
// recorded checks with their freshness, and the state the pure rules derive.
// Fingerprints are computed once per task that has records, with the same
// function the kit's completion gate uses.

import type { CheckFreshness, CheckSnapshot, TaskSnapshot } from '@agentic-sdlc-kit/contracts';
import { diffFingerprint } from '../workflows/evidence-binding.js';
import type { FeatureRunState } from '../workflows/tdd-run-store.js';
import type { TddStepRecord } from '../tdd/cycle.js';
import {
  checkFromRecord,
  deriveTaskState,
  finalPassingRefactor,
  freshnessOf,
  isCheckRecord,
  type CurrentFingerprint,
} from './task-state.js';

export interface PlannedTask {
  readonly id: string;
  readonly description: string;
  readonly dependencies: readonly string[];
  readonly likelyFiles: readonly string[];
}

interface PreparedTask {
  readonly id: string;
  readonly planned: PlannedTask | null;
  readonly phase: TaskSnapshot['phase'];
  readonly completed: boolean;
  readonly records: readonly TddStepRecord[];
  readonly checks: readonly CheckSnapshot[];
  readonly finalFreshness: CheckFreshness | null;
  readonly fingerprintReason: string | null;
}

/**
 * `planned` is null when the plan is not loadable: task ids then come from the
 * run state, and dependencies and descriptions are reported as unknown.
 */
export async function buildTaskItems(
  projectRoot: string,
  planned: readonly PlannedTask[] | null,
  state: FeatureRunState,
  activeTaskId: string | undefined,
): Promise<TaskSnapshot[]> {
  const ids = planned !== null ? planned.map((t) => t.id) : Object.keys(state.tasks);
  const prepared: PreparedTask[] = [];
  for (const id of ids) {
    const entry = planned?.find((t) => t.id === id) ?? null;
    prepared.push(await prepare(projectRoot, id, entry, state));
  }
  const verified = new Set(
    prepared.filter((p) => p.completed && p.finalFreshness === 'fresh').map((p) => p.id),
  );
  return prepared.map((p) => toSnapshot(p, verified, activeTaskId));
}

async function prepare(
  projectRoot: string,
  id: string,
  planned: PlannedTask | null,
  state: FeatureRunState,
): Promise<PreparedTask> {
  const task = state.tasks[id];
  const records = task?.records ?? [];
  const fingerprint =
    planned !== null && records.length > 0 ? await fingerprintOf(projectRoot, planned.likelyFiles) : null;
  const final = finalPassingRefactor(records);
  return {
    id,
    planned,
    phase: task?.phase ?? null,
    completed: task?.phase === 'completed',
    records,
    checks: records
      .filter(isCheckRecord)
      .map((r) => checkFromRecord(r, freshnessOf(r, fingerprint))),
    finalFreshness: final === undefined ? null : freshnessOf(final, fingerprint),
    fingerprintReason: fingerprint !== null && !fingerprint.ok ? fingerprint.reason : null,
  };
}

async function fingerprintOf(projectRoot: string, files: readonly string[]): Promise<CurrentFingerprint> {
  const res = await diffFingerprint(projectRoot, files);
  return res.ok ? { ok: true, value: res.value } : { ok: false, reason: res.error.message };
}

function toSnapshot(p: PreparedTask, verified: ReadonlySet<string>, activeTaskId: string | undefined): TaskSnapshot {
  const blockedBy = (p.planned?.dependencies ?? []).filter((d) => !verified.has(d));
  const verdict = deriveTaskState({
    hasPlanTask: p.planned !== null,
    completed: p.completed,
    records: p.records,
    unmetDependencies: blockedBy,
    finalFreshness: p.finalFreshness,
    fingerprintReason: p.fingerprintReason,
  });
  return {
    id: p.id,
    description: p.planned?.description ?? null,
    dependencies: p.planned !== null ? [...p.planned.dependencies] : null,
    blockedBy,
    state: verdict.state,
    phase: p.phase,
    reason: verdict.reason,
    active: activeTaskId === p.id,
    checks: [...p.checks],
  };
}
