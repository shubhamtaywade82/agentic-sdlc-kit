// packages/core/src/dashboard/run-snapshot.ts
//
// Read-only collection of feature-run snapshots for the dashboard. Every value
// is derived from the records the kit's own gates read:
//   - next action   -> computeNextAction (the protocol `kit next` uses)
//   - tasks         -> the validated plan + the run state (checks, freshness)
//   - checkpoint    -> readFeatureRunCheckpoint (digest-verified)
//   - journal       -> verifyJournal (chain + tail anchor), bounded events, governance
//
// Nothing here writes. A run that cannot be read is reported as `partial` with
// its reason; it is never silently dropped and never filled in.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  type RunSnapshot,
  type RunTasksSnapshot,
  type SectionStatus,
  type TaskCounts,
  type TaskSnapshot,
} from '@agentic-sdlc-kit/contracts';
import { loadPlan } from '../planning/parser.js';
import { computeNextAction } from '../workflows/next-action.js';
import { assertSafeIdSegment, featureRunsDir, loadFeatureRunState, type FeatureRunState } from '../workflows/tdd-run-store.js';
import { buildCheckpointSnapshot } from './checkpoint-snapshot.js';
import { buildJournalSections } from './journal-snapshot.js';
import { buildTaskItems, type PlannedTask } from './task-snapshot.js';

export interface RunSnapshotCollection {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly items: ReadonlyArray<RunSnapshot>;
}

export async function collectRunSnapshots(projectRoot: string): Promise<RunSnapshotCollection> {
  const ids = await listRunIds(projectRoot);
  if (ids.kind === 'unreadable') {
    return { status: 'unavailable', reason: ids.reason, items: [] };
  }
  const items: RunSnapshot[] = [];
  const skipped: string[] = [];
  for (const featureId of ids.featureIds) {
    const built = await buildRunSnapshotIsolated(projectRoot, featureId);
    if (built.ok) items.push(built.value);
    else skipped.push(`${featureId}: ${built.reason}`);
  }
  items.sort((a, b) => a.featureId.localeCompare(b.featureId));
  if (skipped.length > 0) {
    return { status: 'partial', reason: `skipped ${skipped.length} run(s): ${skipped.join('; ')}`, items };
  }
  return { status: 'ok', items };
}

type ListResult = { kind: 'ok'; featureIds: string[] } | { kind: 'unreadable'; reason: string };

async function listRunIds(projectRoot: string): Promise<ListResult> {
  // The store and the dashboard share featureRunsDir, so they cannot disagree about where runs live.
  const dir = featureRunsDir(projectRoot);
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch (err) {
    if (isNotFound(err)) return { kind: 'ok', featureIds: [] };
    return { kind: 'unreadable', reason: `cannot read ${dir}: ${errorMessage(err)}` };
  }
  return {
    kind: 'ok',
    featureIds: entries.filter((e) => e.endsWith('.json')).map((e) => e.slice(0, -'.json'.length)),
  };
}

type BuildResult = { ok: true; value: RunSnapshot } | { ok: false; reason: string };

async function buildRunSnapshot(projectRoot: string, featureId: string): Promise<BuildResult> {
  const next = await computeNextAction({ projectRoot, featureId });
  if (!next.ok) return { ok: false, reason: next.error.message };
  const action = next.value;

  const stateRes = await loadFeatureRunState(projectRoot, featureId);
  const state = stateRes.ok ? stateRes.value : null;
  const tasks = await buildTasksSection(
    projectRoot,
    featureId,
    state,
    stateRes.ok ? null : stateRes.error.message,
    action.taskId,
  );
  const checkpoint = await buildCheckpointSnapshot(projectRoot, featureId, state);
  const sections = await buildJournalSections(projectRoot, featureId);

  return {
    ok: true,
    value: {
      featureId,
      status: action.status,
      requiredAction: action.requiredAction,
      ...(action.taskId !== undefined ? { taskId: action.taskId } : {}),
      ...(action.phase !== undefined ? { phase: action.phase } : {}),
      nextInvocation: action.nextInvocation,
      blockingQuestions: [...action.blockingQuestions],
      tasks,
      checkpoint,
      journal: sections.journal,
      events: sections.events,
      governance: sections.governance,
    },
  };
}

// The builders read records other tools wrote, so one run's unexpected error must cost
// only that run: the others are still collected, and this one is reported as skipped.
async function buildRunSnapshotIsolated(projectRoot: string, featureId: string): Promise<BuildResult> {
  try {
    return await buildRunSnapshot(projectRoot, featureId);
  } catch (err) {
    return { ok: false, reason: `unexpected error: ${errorMessage(err)}` };
  }
}

async function buildTasksSection(
  projectRoot: string,
  featureId: string,
  state: FeatureRunState | null,
  stateError: string | null,
  activeTaskId: string | undefined,
): Promise<RunTasksSnapshot> {
  assertSafeIdSegment(featureId);
  if (state === null) {
    return { status: 'unavailable', reason: stateError ?? 'no run state', counts: null, items: [] };
  }
  const planRes = await loadPlan(path.join(projectRoot, 'docs', 'plans', featureId));
  if (!planRes.ok) {
    // Progress from state is still real; only the plan-derived facts are unknown.
    const items = await buildTaskItems(projectRoot, null, state, activeTaskId);
    return {
      status: 'partial',
      reason: `plan not loadable: ${planRes.error.message}`,
      counts: countFromState(Object.keys(state.tasks), state, null),
      items,
    };
  }
  const planned: PlannedTask[] = planRes.value.plan.tasks.map((t) => ({
    id: t.id,
    description: t.description,
    dependencies: t.dependencies,
    likelyFiles: t.likelyFiles,
  }));
  const items: TaskSnapshot[] = await buildTaskItems(projectRoot, planned, state, activeTaskId);
  const planIds = planned.map((t) => t.id);
  return { status: 'ok', counts: countFromState(planIds, state, planIds.length), items };
}

function countFromState(taskIds: readonly string[], state: FeatureRunState, total: number | null): TaskCounts {
  let completed = 0;
  let running = 0;
  let pending = 0;
  for (const id of taskIds) {
    const t = state.tasks[id];
    if (t === undefined) pending += 1;
    else if (t.phase === 'completed') completed += 1;
    else if (t.records.length > 0) running += 1;
    else pending += 1;
  }
  return { total, completed, running, pending: total === null ? null : pending };
}

function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
