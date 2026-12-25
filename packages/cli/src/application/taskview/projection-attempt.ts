// packages/cli/src/application/taskview/projection-attempt.ts
//
// One claimed projection attempt under the per-task lock: fetch the task
// fresh, skip an already-applied marker, PATCH otherwise, treat
// `syncFailed`/null as non-success retrying with the patch forced, and
// invalidate the link on 404 or project mismatch without touching Kit records.

import { DirectoryLockTimeoutError, withDirectoryLock } from '@agentic-sdlc-kit/core';
import type { WorkOutcome } from '@agentic-sdlc-kit/contracts';
import {
  createTaskViewClient,
  type TaskViewClient,
  type TaskViewTask,
  type TaskViewUpdatedTask,
} from '@agentic-sdlc-kit/taskview-adapter';
import { invalidateLink } from './links.js';
import { completeJob, failJob, type ClaimedJob, type JobFailure } from './outbox.js';
import {
  attemptFromRecord,
  desiredProjection,
  isTaskViewNotFound,
  projectionErrorMessage,
  type DesiredProjection,
  type JobAttemptResult,
  type ProjectOptions,
} from './projection.js';
import { loadWorkOutcome, taskViewCredentials, type TaskViewCredentials } from './results.js';
import {
  loadBridgeState,
  taskProjectionLockPath,
  type BridgeLink,
  type InvalidationReason,
} from './state.js';

interface ProjectionContext {
  readonly projectRoot: string;
  readonly env: NodeJS.ProcessEnv;
  readonly now: Date;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly lockWaitMs: number;
}

interface Attempt {
  readonly context: ProjectionContext;
  readonly claimed: ClaimedJob;
}

function makeContext(projectRoot: string, options: ProjectOptions): ProjectionContext {
  return {
    projectRoot,
    env: options.env ?? process.env,
    now: options.now ?? new Date(),
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
    lockWaitMs: options.lockWaitMs ?? 30_000,
  };
}

function clientFor(creds: TaskViewCredentials, context: ProjectionContext): TaskViewClient {
  return createTaskViewClient({
    baseUrl: creds.baseUrl,
    token: creds.token,
    fetchImpl: context.fetchImpl,
    timeoutMs: context.timeoutMs,
  });
}

async function failAttempt(attempt: Attempt, failure: JobFailure): Promise<JobAttemptResult> {
  const { context, claimed } = attempt;
  const record = await failJob(context.projectRoot, context.env, {
    jobId: claimed.job.id,
    leaseToken: claimed.leaseToken,
    failure,
    now: context.now,
  });
  return attemptFromRecord(record, false);
}

async function cancelMissingTask(
  attempt: Attempt,
  link: BridgeLink,
  reason: InvalidationReason,
  message: string,
): Promise<JobAttemptResult> {
  const { context } = attempt;
  await invalidateLink(context.projectRoot, link.workItemId, reason, {
    env: context.env,
    now: context.now,
  });
  return failAttempt(attempt, { message, retryable: false, terminalStatus: 'cancelled' });
}

type CurrentLink =
  | { readonly ok: true; readonly link: BridgeLink }
  | { readonly ok: false; readonly attempt: JobAttemptResult };

async function currentLink(attempt: Attempt): Promise<CurrentLink> {
  const { context, claimed } = attempt;
  const state = await loadBridgeState(context.projectRoot, context.env);
  const link = state.links[claimed.job.workItemId];
  if (link === undefined || link.status !== 'active') {
    const result = await failAttempt(attempt, {
      message: 'link is no longer active',
      retryable: false,
      terminalStatus: 'cancelled',
    });
    return { ok: false, attempt: result };
  }
  if (link.revision !== claimed.job.linkRevision) {
    const result = await failAttempt(attempt, {
      message: 'link revision advanced',
      retryable: false,
      terminalStatus: 'superseded',
    });
    return { ok: false, attempt: result };
  }
  return { ok: true, link };
}

type TaskRead =
  | { readonly ok: true; readonly task: TaskViewTask }
  | { readonly ok: false; readonly attempt: JobAttemptResult };

async function readTask(
  attempt: Attempt,
  link: BridgeLink,
  client: TaskViewClient,
): Promise<TaskRead> {
  try {
    return { ok: true, task: await client.getTask(link.taskId) };
  } catch (error) {
    if (isTaskViewNotFound(error)) {
      const result = await cancelMissingTask(
        attempt,
        link,
        'task-not-found',
        'TaskView task not found; link invalidated',
      );
      return { ok: false, attempt: result };
    }
    const result = await failAttempt(attempt, {
      message: projectionErrorMessage(error),
      retryable: true,
    });
    return { ok: false, attempt: result };
  }
}

type PreparedProjection =
  | {
      readonly ok: true;
      readonly client: TaskViewClient;
      readonly task: TaskViewTask;
      readonly outcome: WorkOutcome;
    }
  | { readonly ok: false; readonly attempt: JobAttemptResult };

async function prepareProjection(attempt: Attempt, link: BridgeLink): Promise<PreparedProjection> {
  const { context } = attempt;
  const outcome = await loadWorkOutcome(context.projectRoot, link.result.requestId, context.env);
  if (!outcome.ok) {
    const result = await failAttempt(attempt, { message: outcome.message, retryable: false });
    return { ok: false, attempt: result };
  }
  const creds = taskViewCredentials(context.env);
  if (creds === null) {
    const result = await failAttempt(attempt, {
      message: 'TASKVIEW_URL and TASKVIEW_TOKEN must be set',
      retryable: true,
    });
    return { ok: false, attempt: result };
  }
  const client = clientFor(creds, context);
  const read = await readTask(attempt, link, client);
  if (!read.ok) return read;
  return { ok: true, client, task: read.task, outcome: outcome.outcome };
}

type TaskUpdate =
  | { readonly ok: true; readonly updated: TaskViewUpdatedTask | null }
  | { readonly ok: false; readonly attempt: JobAttemptResult };

async function updateTask(
  attempt: Attempt,
  link: BridgeLink,
  client: TaskViewClient,
  desired: DesiredProjection,
): Promise<TaskUpdate> {
  try {
    return { ok: true, updated: await client.updateTask(desired.patch) };
  } catch (error) {
    if (isTaskViewNotFound(error)) {
      const result = await cancelMissingTask(
        attempt,
        link,
        'task-not-found',
        'TaskView task not found; link invalidated',
      );
      return { ok: false, attempt: result };
    }
    const result = await failAttempt(attempt, {
      message: projectionErrorMessage(error),
      retryable: true,
    });
    return { ok: false, attempt: result };
  }
}

async function recordCompletion(
  attempt: Attempt,
  desired: DesiredProjection,
  patched: boolean,
  skipped: boolean,
): Promise<JobAttemptResult> {
  const { context, claimed } = attempt;
  const record = await completeJob(context.projectRoot, context.env, {
    jobId: claimed.job.id,
    leaseToken: claimed.leaseToken,
    result: { marker: desired.marker, complete: desired.complete, patched },
    now: context.now,
  });
  return attemptFromRecord(record, skipped);
}

async function applyPatch(
  attempt: Attempt,
  link: BridgeLink,
  client: TaskViewClient,
  desired: DesiredProjection,
): Promise<JobAttemptResult> {
  const update = await updateTask(attempt, link, client, desired);
  if (!update.ok) return update.attempt;
  if (update.updated === null) {
    return failAttempt(attempt, {
      message: 'TaskView PATCH returned no task',
      retryable: true,
    });
  }
  if (update.updated.syncFailed === true) {
    return failAttempt(attempt, {
      message: 'TaskView reported syncFailed',
      retryable: true,
      forcePatch: true,
    });
  }
  return recordCompletion(attempt, desired, true, false);
}

async function applyProjection(
  context: ProjectionContext,
  claimed: ClaimedJob,
): Promise<JobAttemptResult> {
  const attempt: Attempt = { context, claimed };
  const current = await currentLink(attempt);
  if (!current.ok) return current.attempt;
  const link = current.link;
  const prepared = await prepareProjection(attempt, link);
  if (!prepared.ok) return prepared.attempt;
  if (prepared.task.goalId !== link.goalId) {
    const message = `TaskView task #${prepared.task.id} belongs to project ${prepared.task.goalId}, not ${link.goalId}; link invalidated`;
    return cancelMissingTask(attempt, link, 'project-mismatch', message);
  }
  const recheck = await currentLink(attempt);
  if (!recheck.ok) return recheck.attempt;
  const desired = desiredProjection(prepared.task, prepared.outcome);
  if (desired.alreadyApplied && claimed.job.forcePatch !== true) {
    return recordCompletion(attempt, desired, false, true);
  }
  return applyPatch(attempt, link, prepared.client, desired);
}

/** Run one claimed projection under the per-task lock. */
export async function projectClaimedJob(
  projectRoot: string,
  claimed: ClaimedJob,
  options: ProjectOptions = {},
): Promise<JobAttemptResult> {
  const context = makeContext(projectRoot, options);
  const lockPath = taskProjectionLockPath(projectRoot, claimed.job.workItemId, context.env);
  try {
    return await withDirectoryLock(lockPath, () => applyProjection(context, claimed), {
      waitMs: context.lockWaitMs,
    });
  } catch (error) {
    if (error instanceof DirectoryLockTimeoutError) {
      return failAttempt(
        { context, claimed },
        { message: 'projection lock is held by another worker', retryable: true },
      );
    }
    throw error;
  }
}
