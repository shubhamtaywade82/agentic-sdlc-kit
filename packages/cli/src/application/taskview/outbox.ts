// packages/cli/src/application/taskview/outbox.ts
//
// Durable outbox for derived TaskView projections. Jobs are claimed with a
// lease, retried with exponential backoff, and end in dead-letter visibility
// when attempts run out. Projection state is only recorded for the current
// active link revision, so stale workers cannot overwrite a newer result.

import { randomUUID } from 'node:crypto';
import { escapeControls } from '@agentic-sdlc-kit/core';
import {
  updateBridgeState,
  type BridgeLink,
  type BridgeState,
  type OutboxJob,
  type OutboxJobStatus,
} from './state.js';

export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_LEASE_MS = 60_000;
export const RETRY_BASE_MS = 1_000;
export const RETRY_MAX_MS = 3_600_000;

export interface EnqueuedProjection {
  readonly job: OutboxJob;
  readonly created: boolean;
}

export interface ClaimedJob {
  readonly job: OutboxJob;
  readonly leaseToken: string;
}

export interface JobRecordResult {
  readonly recorded: boolean;
  readonly job: OutboxJob | null;
}

export interface JobFailure {
  readonly message: string;
  readonly retryable: boolean;
  readonly terminalStatus?: 'cancelled' | 'superseded';
  readonly forcePatch?: boolean;
}

export function nextRetryDelayMs(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);
  return Math.min(RETRY_BASE_MS * 2 ** exponent, RETRY_MAX_MS);
}

function isOpen(job: OutboxJob): boolean {
  return job.status === 'pending' || job.status === 'in-flight';
}

function supersedeOldPendingJobs(
  state: BridgeState,
  link: BridgeLink,
  nowIso: string,
): void {
  for (const job of Object.values(state.outbox)) {
    if (
      job.workItemId === link.workItemId &&
      job.status === 'pending' &&
      job.linkRevision !== link.revision
    ) {
      job.status = 'superseded';
      job.updatedAt = nowIso;
      job.lastError = 'link revision advanced';
    }
  }
}

/** Queue one projection for the link's current revision; an open job for it is reused. */
export function enqueueProjectionJob(
  state: BridgeState,
  link: BridgeLink,
  nowIso: string,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
): EnqueuedProjection {
  const open = Object.values(state.outbox).find(
    (job) => job.workItemId === link.workItemId && isOpen(job) && job.linkRevision === link.revision,
  );
  if (open !== undefined) return { job: structuredClone(open), created: false };
  supersedeOldPendingJobs(state, link, nowIso);
  const job: OutboxJob = {
    id: randomUUID(),
    kind: 'project',
    workItemId: link.workItemId,
    goalId: link.goalId,
    taskId: link.taskId,
    linkRevision: link.revision,
    status: 'pending',
    attempts: 0,
    maxAttempts,
    createdAt: nowIso,
    updatedAt: nowIso,
    nextAttemptAt: nowIso,
  };
  state.outbox[job.id] = job;
  return { job: structuredClone(job), created: true };
}

/** Cancel every pending projection job for a link; in-flight jobs are cancelled when they return. */
export function cancelPendingJobs(
  state: BridgeState,
  workItemId: string,
  reason: string,
  nowIso: string,
): number {
  let cancelled = 0;
  for (const job of Object.values(state.outbox)) {
    if (job.workItemId === workItemId && job.status === 'pending') {
      job.status = 'cancelled';
      job.updatedAt = nowIso;
      job.lastError = escapeControls(reason).slice(0, 500);
      cancelled += 1;
    }
  }
  return cancelled;
}

/** Re-open expired leases and cancel/supersede jobs whose link moved on. */
function normalizeOutbox(state: BridgeState, nowMs: number, nowIso: string): void {
  for (const job of Object.values(state.outbox)) {
    const link = state.links[job.workItemId];
    if (job.status === 'pending') {
      if (link === undefined || link.status !== 'active') {
        job.status = 'cancelled';
        job.updatedAt = nowIso;
        job.lastError = 'link is no longer active';
      } else if (link.revision !== job.linkRevision) {
        job.status = 'superseded';
        job.updatedAt = nowIso;
        job.lastError = 'link revision advanced';
      }
      continue;
    }
    if (job.status !== 'in-flight' || job.lease === undefined) continue;
    if (Date.parse(job.lease.expiresAt) > nowMs) continue;
    delete job.lease;
    job.updatedAt = nowIso;
    if (link === undefined || link.status !== 'active') {
      job.status = 'cancelled';
      job.lastError = 'link is no longer active';
    } else if (link.revision !== job.linkRevision) {
      job.status = 'superseded';
      job.lastError = 'link revision advanced';
    } else if (job.attempts >= job.maxAttempts) {
      job.status = 'dead-letter';
      job.lastError = 'projection worker lease expired; max attempts reached';
    } else {
      job.status = 'pending';
      job.nextAttemptAt = nowIso;
      job.lastError = 'projection worker lease expired; retrying';
    }
  }
}

function dueJobs(state: BridgeState, nowMs: number): OutboxJob[] {
  return Object.values(state.outbox)
    .filter((job) => job.status === 'pending' && Date.parse(job.nextAttemptAt) <= nowMs)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}

/** Atomically claim the next due projection job (or recover an expired lease). */
export async function claimDueJob(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
  options: { readonly now: Date; readonly leaseMs?: number },
): Promise<ClaimedJob | null> {
  const nowMs = options.now.getTime();
  const nowIso = options.now.toISOString();
  const leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
  return updateBridgeState(projectRoot, env, (state) => {
    normalizeOutbox(state, nowMs, nowIso);
    for (const job of dueJobs(state, nowMs)) {
      if (job.attempts >= job.maxAttempts) {
        job.status = 'dead-letter';
        job.updatedAt = nowIso;
        job.lastError = 'projection max attempts reached';
        continue;
      }
      const leaseToken = randomUUID();
      job.attempts += 1;
      job.status = 'in-flight';
      job.updatedAt = nowIso;
      job.lease = { token: leaseToken, expiresAt: new Date(nowMs + leaseMs).toISOString() };
      return { job: structuredClone(job), leaseToken };
    }
    return null;
  });
}

function leaseMatches(job: OutboxJob | undefined, leaseToken: string): job is OutboxJob {
  return job !== undefined && job.status === 'in-flight' && job.lease?.token === leaseToken;
}

/** Record a confirmed projection for the current link revision. */
export async function completeJob(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
  input: {
    readonly jobId: string;
    readonly leaseToken: string;
    readonly result: { readonly marker: string; readonly complete: boolean; readonly patched: boolean };
    readonly now: Date;
  },
): Promise<JobRecordResult> {
  const nowIso = input.now.toISOString();
  return updateBridgeState(projectRoot, env, (state) => {
    const job = state.outbox[input.jobId];
    if (!leaseMatches(job, input.leaseToken)) {
      return { recorded: false, job: job === undefined ? null : structuredClone(job) };
    }
    delete job.lease;
    delete job.forcePatch;
    job.updatedAt = nowIso;
    const link = state.links[job.workItemId];
    if (link === undefined || link.status !== 'active') {
      job.status = 'cancelled';
      job.lastError = 'link is no longer active';
      return { recorded: true, job: structuredClone(job) };
    }
    if (link.revision !== job.linkRevision) {
      job.status = 'superseded';
      job.lastError = 'link revision advanced';
      return { recorded: true, job: structuredClone(job) };
    }
    job.status = 'succeeded';
    delete job.lastError;
    job.result = { ...input.result };
    link.projection = {
      linkRevision: job.linkRevision,
      marker: input.result.marker,
      complete: input.result.complete,
      appliedAt: nowIso,
      patched: input.result.patched,
    };
    link.updatedAt = nowIso;
    return { recorded: true, job: structuredClone(job) };
  });
}

function nextFailureStatus(job: OutboxJob, failure: JobFailure): OutboxJobStatus {
  if (failure.terminalStatus !== undefined) return failure.terminalStatus;
  if (!failure.retryable || job.attempts >= job.maxAttempts) return 'dead-letter';
  return 'pending';
}

/** Record a failed projection attempt: retry with backoff or end in dead-letter/cancelled. */
export async function failJob(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
  input: {
    readonly jobId: string;
    readonly leaseToken: string;
    readonly failure: JobFailure;
    readonly now: Date;
  },
): Promise<JobRecordResult> {
  const nowIso = input.now.toISOString();
  return updateBridgeState(projectRoot, env, (state) => {
    const job = state.outbox[input.jobId];
    if (!leaseMatches(job, input.leaseToken)) {
      return { recorded: false, job: job === undefined ? null : structuredClone(job) };
    }
    delete job.lease;
    job.updatedAt = nowIso;
    job.lastError = escapeControls(input.failure.message).slice(0, 500);
    if (input.failure.forcePatch === true) job.forcePatch = true;
    const status = nextFailureStatus(job, input.failure);
    job.status = status;
    if (status === 'pending') {
      job.nextAttemptAt = new Date(
        input.now.getTime() + nextRetryDelayMs(job.attempts),
      ).toISOString();
    }
    return { recorded: true, job: structuredClone(job) };
  });
}

export function deadLetterJobs(state: BridgeState): OutboxJob[] {
  return Object.values(state.outbox)
    .filter((job) => job.status === 'dead-letter')
    .map((job) => structuredClone(job));
}
