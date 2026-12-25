// packages/cli/src/application/taskview/links.ts
//
// Durable link store between one TaskView task and one Kit result. The link
// owns a revision that advances whenever the target or validity changes;
// projection jobs record the revision they were built for, so a stale worker
// can never overwrite a newer link or projection marker.

import { taskViewWorkItemId } from '@agentic-sdlc-kit/taskview-adapter';
import { cancelPendingJobs, enqueueProjectionJob } from './outbox.js';
import { loadWorkOutcome } from './results.js';
import {
  updateBridgeState,
  type BridgeLink,
  type BridgeState,
  type InvalidationReason,
  type OutboxJob,
} from './state.js';

export interface LinkTaskInput {
  readonly goalId: number;
  readonly taskId: number;
  readonly requestId: string;
}

export interface LinkTaskOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly now?: Date;
}

export type LinkTaskStatus = 'linked' | 'updated' | 'reactivated' | 'unchanged';

export type LinkTaskResult =
  | {
      readonly ok: true;
      readonly status: LinkTaskStatus;
      readonly link: BridgeLink;
      readonly job?: OutboxJob;
    }
  | { readonly ok: false; readonly message: string };

export function workItemIdFor(goalId: number, taskId: number): string {
  return taskViewWorkItemId({ goalId, id: taskId });
}

function validIds(input: LinkTaskInput): boolean {
  return (
    Number.isSafeInteger(input.goalId) &&
    input.goalId > 0 &&
    Number.isSafeInteger(input.taskId) &&
    input.taskId > 0
  );
}

/** Invalidate one active link, advance its revision, and cancel pending projections. */
export function invalidateLinkInState(
  state: BridgeState,
  workItemId: string,
  reason: InvalidationReason,
  nowIso: string,
): BridgeLink | null {
  const link = state.links[workItemId];
  if (link === undefined || link.status !== 'active') return null;
  link.status = 'invalidated';
  link.invalidationReason = reason;
  link.revision += 1;
  link.updatedAt = nowIso;
  cancelPendingJobs(state, workItemId, `link invalidated: ${reason}`, nowIso);
  return link;
}

/** Invalidate every active link for a deleted TaskView task; goalId 0 is TaskView's fallback. */
export function invalidateLinksByTaskInState(
  state: BridgeState,
  goalId: number,
  taskId: number,
  reason: InvalidationReason,
  nowIso: string,
): string[] {
  const invalidated: string[] = [];
  for (const link of Object.values(state.links)) {
    if (link.taskId !== taskId || (goalId !== 0 && link.goalId !== goalId)) continue;
    if (invalidateLinkInState(state, link.workItemId, reason, nowIso) !== null) {
      invalidated.push(link.workItemId);
    }
  }
  return invalidated;
}

export async function invalidateLink(
  projectRoot: string,
  workItemId: string,
  reason: InvalidationReason,
  options: LinkTaskOptions = {},
): Promise<BridgeLink | null> {
  const env = options.env ?? process.env;
  const nowIso = (options.now ?? new Date()).toISOString();
  return updateBridgeState(projectRoot, env, (state) => {
    const link = invalidateLinkInState(state, workItemId, reason, nowIso);
    return link === null ? null : structuredClone(link);
  });
}

interface LinkMutation {
  readonly status: LinkTaskStatus;
  readonly link: BridgeLink;
  readonly job?: OutboxJob;
}

function mutateLink(
  state: BridgeState,
  input: LinkTaskInput,
  nowIso: string,
): LinkMutation {
  const workItemId = workItemIdFor(input.goalId, input.taskId);
  const existing = state.links[workItemId];
  if (existing === undefined) {
    const link: BridgeLink = {
      workItemId,
      goalId: input.goalId,
      taskId: input.taskId,
      result: { kind: 'work-outcome', requestId: input.requestId },
      revision: 1,
      status: 'active',
      linkedAt: nowIso,
      updatedAt: nowIso,
    };
    state.links[workItemId] = link;
    const { job } = enqueueProjectionJob(state, link, nowIso);
    return { status: 'linked', link: structuredClone(link), job };
  }
  if (existing.status === 'invalidated') {
    existing.status = 'active';
    delete existing.invalidationReason;
    existing.result = { kind: 'work-outcome', requestId: input.requestId };
    existing.revision += 1;
    existing.updatedAt = nowIso;
    const { job } = enqueueProjectionJob(state, existing, nowIso);
    return { status: 'reactivated', link: structuredClone(existing), job };
  }
  if (existing.result.requestId === input.requestId) {
    if (existing.projection?.linkRevision === existing.revision) {
      return { status: 'unchanged', link: structuredClone(existing) };
    }
    const { job } = enqueueProjectionJob(state, existing, nowIso);
    return { status: 'unchanged', link: structuredClone(existing), job };
  }
  existing.result = { kind: 'work-outcome', requestId: input.requestId };
  existing.revision += 1;
  existing.updatedAt = nowIso;
  const { job } = enqueueProjectionJob(state, existing, nowIso);
  return { status: 'updated', link: structuredClone(existing), job };
}

/** Create, retarget, reactivate, or confirm a durable TaskView task ↔ Kit outcome link. */
export async function linkTaskToOutcome(
  projectRoot: string,
  input: LinkTaskInput,
  options: LinkTaskOptions = {},
): Promise<LinkTaskResult> {
  if (!validIds(input)) return { ok: false, message: 'goalId and taskId must be positive integers' };
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const outcome = await loadWorkOutcome(projectRoot, input.requestId, env);
  if (!outcome.ok) return outcome;
  const nowIso = now.toISOString();
  const mutation = await updateBridgeState(projectRoot, env, (state) =>
    mutateLink(state, input, nowIso),
  );
  return { ok: true, ...mutation };
}
