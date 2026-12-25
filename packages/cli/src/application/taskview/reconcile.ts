// packages/cli/src/application/taskview/reconcile.ts
//
// Drift detection and reconciliation from Kit-authoritative results. The
// reconciler reads TaskView tasks, invalidates links whose task vanished or
// moved projects, enqueues projection jobs for drifted or stale projections,
// and drains the outbox. It never writes Kit results or reads TaskView
// completion as a Kit fact.

import { createTaskViewClient, type TaskViewClient } from '@agentic-sdlc-kit/taskview-adapter';
import { processInbox, type InboxProcessSummary } from './inbox.js';
import { invalidateLink } from './links.js';
import { enqueueProjectionJob } from './outbox.js';
import {
  desiredProjection,
  isTaskViewNotFound,
  projectionErrorMessage,
} from './projection.js';
import {
  loadWorkOutcome,
  taskViewCredentials,
  type TaskViewCredentials,
} from './results.js';
import {
  loadBridgeState,
  updateBridgeState,
  type BridgeLink,
  type BridgeState,
  type InvalidationReason,
} from './state.js';
import {
  drainOutbox,
  emptyDrainSummary,
  type DrainOptions,
  type DrainSummary,
} from './worker.js';

export interface ReconcileFailure {
  readonly workItemId: string;
  readonly error: string;
}

export interface ReconcileReport {
  readonly ok: boolean;
  readonly inbox: InboxProcessSummary;
  readonly linksChecked: number;
  readonly driftFound: number;
  readonly invalidated: readonly string[];
  readonly jobsEnqueued: number;
  readonly failures: readonly ReconcileFailure[];
  readonly drain: DrainSummary;
}

export type ReconcileOptions = DrainOptions;

interface LinkReconcileResult {
  readonly drift: boolean;
  readonly jobCreated: boolean;
  readonly invalidated?: string;
  readonly failure?: ReconcileFailure;
}

interface ReconcileRun {
  readonly projectRoot: string;
  readonly env: NodeJS.ProcessEnv;
  readonly now: Date;
  readonly options: ReconcileOptions;
}

interface ReconcileContext extends ReconcileRun {
  readonly client: TaskViewClient;
}

function failureFor(workItemId: string, error: string): LinkReconcileResult {
  return { drift: false, jobCreated: false, failure: { workItemId, error } };
}

async function invalidateFor(
  context: ReconcileContext,
  link: BridgeLink,
  reason: InvalidationReason,
): Promise<LinkReconcileResult> {
  const invalidated = await invalidateLink(context.projectRoot, link.workItemId, reason, {
    env: context.env,
    now: context.now,
  });
  return {
    drift: false,
    jobCreated: false,
    ...(invalidated === null ? {} : { invalidated: invalidated.workItemId }),
  };
}

async function enqueueForLink(
  context: ReconcileContext,
  link: BridgeLink,
): Promise<boolean> {
  const nowIso = context.now.toISOString();
  return updateBridgeState(context.projectRoot, context.env, (state) => {
    const current = state.links[link.workItemId];
    if (current === undefined || current.status !== 'active') return false;
    return enqueueProjectionJob(state, current, nowIso).created;
  });
}

type TaskFetch =
  | { readonly ok: true; readonly task: Awaited<ReturnType<TaskViewClient['getTask']>> }
  | { readonly ok: false; readonly result: LinkReconcileResult };

async function fetchLinkTask(
  context: ReconcileContext,
  link: BridgeLink,
): Promise<TaskFetch> {
  try {
    return { ok: true, task: await context.client.getTask(link.taskId) };
  } catch (error) {
    if (isTaskViewNotFound(error)) {
      return { ok: false, result: await invalidateFor(context, link, 'task-not-found') };
    }
    return { ok: false, result: failureFor(link.workItemId, projectionErrorMessage(error)) };
  }
}

async function reconcileOneLink(
  context: ReconcileContext,
  link: BridgeLink,
): Promise<LinkReconcileResult> {
  const outcome = await loadWorkOutcome(context.projectRoot, link.result.requestId, context.env);
  if (!outcome.ok) return failureFor(link.workItemId, outcome.message);
  const fetched = await fetchLinkTask(context, link);
  if (!fetched.ok) return fetched.result;
  if (fetched.task.goalId !== link.goalId) {
    return invalidateFor(context, link, 'project-mismatch');
  }
  const desired = desiredProjection(fetched.task, outcome.outcome);
  const drift = !desired.markerPresent || !desired.completeMatches;
  const staleProjection = link.projection?.linkRevision !== link.revision;
  const jobCreated =
    drift || staleProjection ? await enqueueForLink(context, link) : false;
  return { drift, jobCreated };
}

function initialReport(inbox: InboxProcessSummary, linksChecked: number): ReconcileReport {
  return {
    ok: false,
    inbox,
    linksChecked,
    driftFound: 0,
    invalidated: [],
    jobsEnqueued: 0,
    failures: [],
    drain: emptyDrainSummary(),
  };
}

function activeLinks(state: BridgeState): BridgeLink[] {
  return Object.values(state.links)
    .filter((link) => link.status === 'active')
    .sort((a, b) => a.workItemId.localeCompare(b.workItemId));
}

function scanActiveLinks(
  links: readonly BridgeLink[],
  context: ReconcileContext,
): Promise<LinkReconcileResult[]> {
  return Promise.all(links.map((link) => reconcileOneLink(context, link)));
}

function makeContext(run: ReconcileRun, creds: TaskViewCredentials): ReconcileContext {
  return {
    ...run,
    client: createTaskViewClient({
      baseUrl: creds.baseUrl,
      token: creds.token,
      fetchImpl: run.options.fetchImpl,
      timeoutMs: run.options.timeoutMs,
    }),
  };
}

function withMissingCredentials(report: ReconcileReport): ReconcileReport {
  return {
    ...report,
    failures: [{ workItemId: '*', error: 'TASKVIEW_URL and TASKVIEW_TOKEN must be set' }],
  };
}

function finalizeReport(
  report: ReconcileReport,
  results: readonly LinkReconcileResult[],
  drain: DrainSummary,
): ReconcileReport {
  const failures = results.flatMap((result) => (result.failure ? [result.failure] : []));
  return {
    ...report,
    ok: failures.length === 0 && drain.retried === 0 && drain.deadLettered === 0,
    driftFound: results.filter((result) => result.drift).length,
    invalidated: results.flatMap((result) =>
      result.invalidated === undefined ? [] : [result.invalidated],
    ),
    jobsEnqueued: results.filter((result) => result.jobCreated).length,
    failures,
    drain,
  };
}

/** Reconcile every active link from Kit state, then drain due projections. */
export async function reconcileBridge(
  projectRoot: string,
  options: ReconcileOptions = {},
): Promise<ReconcileReport> {
  const run: ReconcileRun = {
    projectRoot,
    env: options.env ?? process.env,
    now: options.now ?? new Date(),
    options,
  };
  const inbox = await processInbox(run.projectRoot, run.env, run.now);
  const links = activeLinks(await loadBridgeState(run.projectRoot, run.env));
  const report = initialReport(inbox, links.length);
  const creds = taskViewCredentials(run.env);
  if (links.length > 0 && creds === null) return withMissingCredentials(report);
  const results =
    creds === null ? [] : await scanActiveLinks(links, makeContext(run, creds));
  const drain = await drainOutbox(run.projectRoot, { ...options, env: run.env, now: run.now });
  return finalizeReport(report, results, drain);
}
