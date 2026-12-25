// packages/cli/src/application/taskview/inbox.ts
//
// Durable inbox for verified TaskView webhook deliveries. TaskView retries
// deliveries without a stable delivery id, so the idempotency key is the
// SHA-256 of the canonical parsed event: an identical replay or duplicate
// delivery is a no-op. A webhook is only an invalidation/refresh signal and
// never changes Kit lifecycle or evidence.

import { createHash } from 'node:crypto';
import { canonicalizeJson } from '@agentic-sdlc-kit/contracts';
import {
  verifyAndParseTaskViewWebhook,
  type TaskViewWebhookEvent,
  type WebhookRejectReason,
} from '@agentic-sdlc-kit/taskview-adapter';
import { invalidateLinksByTaskInState, workItemIdFor } from './links.js';
import { enqueueProjectionJob } from './outbox.js';
import {
  updateBridgeState,
  type BridgeState,
  type InboxEntry,
  type InboxOutcome,
} from './state.js';

export interface ReceiveWebhookOptions {
  readonly projectRoot: string;
  readonly rawBody: string;
  readonly signature: string | undefined;
  readonly secret: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly now?: Date;
}

export type ReceiveWebhookResult =
  | {
      readonly ok: true;
      readonly status: 'accepted' | 'duplicate';
      readonly key: string;
      readonly eventName: TaskViewWebhookEvent['event'];
    }
  | { readonly ok: false; readonly reason: WebhookRejectReason };

export interface InboxProcessSummary {
  readonly processed: number;
  readonly invalidated: number;
  readonly jobsEnqueued: number;
}

export function webhookIdempotencyKey(event: TaskViewWebhookEvent): string {
  return createHash('sha256').update(canonicalizeJson(event), 'utf8').digest('hex');
}

/** Verify the raw-body signature, parse, and store one deduplicated inbox entry. */
export async function receiveTaskViewWebhook(
  options: ReceiveWebhookOptions,
): Promise<ReceiveWebhookResult> {
  const verified = verifyAndParseTaskViewWebhook({
    rawBody: options.rawBody,
    signature: options.signature,
    secret: options.secret,
  });
  if (!verified.ok) return { ok: false, reason: verified.reason };
  const key = webhookIdempotencyKey(verified.event);
  const env = options.env ?? process.env;
  const nowIso = (options.now ?? new Date()).toISOString();
  const status = await updateBridgeState(options.projectRoot, env, (state) => {
    if (state.inbox[key] !== undefined) return 'duplicate' as const;
    const entry: InboxEntry = {
      key,
      event: verified.event,
      receivedAt: nowIso,
      status: 'pending',
    };
    state.inbox[key] = entry;
    return 'accepted' as const;
  });
  return { ok: true, status, key, eventName: verified.event.event };
}

interface AppliedEvent {
  readonly outcome: InboxOutcome;
  readonly invalidated: number;
  readonly enqueued: number;
}

function applyInboxEvent(state: BridgeState, event: TaskViewWebhookEvent, nowIso: string): AppliedEvent {
  if (event.event === 'webhook.test') {
    return { outcome: 'ignored', invalidated: 0, enqueued: 0 };
  }
  if (event.event === 'task.deleted') {
    const invalidated = invalidateLinksByTaskInState(
      state,
      event.goalId,
      event.taskId,
      'task-deleted',
      nowIso,
    );
    return {
      outcome: invalidated.length > 0 ? 'link-invalidated' : 'ignored',
      invalidated: invalidated.length,
      enqueued: 0,
    };
  }
  const workItemId = workItemIdFor(event.task.goalId, event.task.id);
  const link = state.links[workItemId];
  if (link === undefined || link.status !== 'active') {
    return { outcome: 'ignored', invalidated: 0, enqueued: 0 };
  }
  const { created } = enqueueProjectionJob(state, link, nowIso);
  return { outcome: 'projection-enqueued', invalidated: 0, enqueued: created ? 1 : 0 };
}

/** Process pending inbox events in receive order; duplicate delivery never reaches here. */
export async function processInbox(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
  now: Date,
): Promise<InboxProcessSummary> {
  const nowIso = now.toISOString();
  return updateBridgeState(projectRoot, env, (state) => {
    const pending = Object.values(state.inbox)
      .filter((entry) => entry.status === 'pending')
      .sort(
        (a, b) =>
          Date.parse(a.receivedAt) - Date.parse(b.receivedAt) || a.key.localeCompare(b.key),
      );
    let invalidated = 0;
    let jobsEnqueued = 0;
    for (const entry of pending) {
      const applied = applyInboxEvent(state, entry.event, nowIso);
      entry.status = 'processed';
      entry.processedAt = nowIso;
      entry.outcome = applied.outcome;
      invalidated += applied.invalidated;
      jobsEnqueued += applied.enqueued;
    }
    return { processed: pending.length, invalidated, jobsEnqueued };
  });
}
