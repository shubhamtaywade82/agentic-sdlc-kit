// packages/core/src/dashboard/run-snapshot.ts
//
// Read-only collection of feature-run snapshots for the dashboard. Every
// value is derived from the same records the kit's own gates read:
//   - the next action  -> computeNextAction (the protocol `kit next` uses)
//   - task counts      -> the validated plan (total) and the run state (progress)
//   - journal          -> verifyJournal (chain + tail anchor) and the last event
//
// Nothing here writes. A run that cannot be read is reported as `partial`
// with its reason; it is never silently dropped and never filled in.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  type RunSnapshot,
  type SectionStatus,
  type TaskCounts,
  type RunJournalSnapshot,
  type RunTasksSnapshot,
} from '@agentic-sdlc-kit/contracts';
import { loadPlan } from '../planning/parser.js';
import { computeNextAction } from '../workflows/next-action.js';
import { featureRunPath, loadFeatureRunState, type FeatureRunState } from '../workflows/tdd-run-store.js';
import { readJournal, verifyJournal } from '../workflows/journal.js';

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
    const built = await buildRunSnapshot(projectRoot, featureId);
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
  // The run directory is derived from featureRunPath so the dashboard can
  // never disagree with the store about where runs live.
  const dir = path.dirname(featureRunPath(projectRoot, 'PROBE'));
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
  const tasks = await buildTasks(projectRoot, featureId, state, stateRes.ok ? null : stateRes.error.message);
  const journal = await buildJournal(projectRoot, featureId);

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
      journal,
    },
  };
}

async function buildTasks(
  projectRoot: string,
  featureId: string,
  state: FeatureRunState | null,
  stateError: string | null,
): Promise<RunTasksSnapshot> {
  if (state === null) {
    return { status: 'unavailable', reason: stateError ?? 'no run state', counts: null };
  }
  const planRes = await loadPlan(path.join(projectRoot, 'docs', 'plans', featureId));
  if (!planRes.ok) {
    // Progress from state is still real; only the plan-derived total is unknown.
    return {
      status: 'partial',
      reason: `plan not loadable: ${planRes.error.message}`,
      counts: countFromState(Object.keys(state.tasks), state, null),
    };
  }
  const planIds = planRes.value.plan.tasks.map((t) => t.id);
  return { status: 'ok', counts: countFromState(planIds, state, planIds.length) };
}

function countFromState(
  taskIds: readonly string[],
  state: FeatureRunState,
  total: number | null,
): TaskCounts {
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

async function buildJournal(projectRoot: string, featureId: string): Promise<RunJournalSnapshot> {
  const verified = await verifyJournal(projectRoot, featureId);
  if (!verified.ok) {
    return {
      status: 'unavailable',
      reason: verified.error.message,
      eventCount: null,
      anchor: null,
      lastEventKind: null,
      lastEventAt: null,
    };
  }
  const events = await readJournal(projectRoot, featureId);
  const last = events.ok ? events.value[events.value.length - 1] : undefined;
  const truncated = verified.value.anchor === 'truncated';
  return {
    status: truncated ? 'partial' : 'ok',
    ...(truncated ? { reason: 'journal tail does not match the persisted anchor (possible truncation)' } : {}),
    eventCount: verified.value.eventCount,
    anchor: verified.value.anchor,
    lastEventKind: last?.kind ?? null,
    lastEventAt: last?.ts ?? null,
  };
}

function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ENOENT';
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
