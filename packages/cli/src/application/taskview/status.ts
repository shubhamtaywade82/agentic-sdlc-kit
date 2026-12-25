// packages/cli/src/application/taskview/status.ts
//
// Operator summary of the durable bridge state: link counts, inbox/outbox
// status, and dead-letter visibility. Never includes webhook payloads or
// TaskView credentials.

import { deadLetterJobs } from './outbox.js';
import { loadBridgeState, type OutboxJobStatus } from './state.js';

export interface DeadLetterSummary {
  readonly jobId: string;
  readonly workItemId: string;
  readonly goalId: number;
  readonly taskId: number;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly lastError: string;
  readonly updatedAt: string;
}

export interface BridgeStatusReport {
  readonly links: {
    readonly total: number;
    readonly active: number;
    readonly invalidated: number;
    readonly staleProjection: number;
  };
  readonly inbox: { readonly total: number; readonly pending: number; readonly processed: number };
  readonly outbox: Record<OutboxJobStatus | 'total', number>;
  readonly deadLetters: readonly DeadLetterSummary[];
}

const OUTBOX_STATUSES: readonly OutboxJobStatus[] = [
  'pending',
  'in-flight',
  'succeeded',
  'dead-letter',
  'cancelled',
  'superseded',
];

function emptyOutboxCounts(): Record<OutboxJobStatus | 'total', number> {
  return {
    total: 0,
    pending: 0,
    'in-flight': 0,
    succeeded: 0,
    'dead-letter': 0,
    cancelled: 0,
    superseded: 0,
  };
}

function deadLetterSummary(job: ReturnType<typeof deadLetterJobs>[number]): DeadLetterSummary {
  return {
    jobId: job.id,
    workItemId: job.workItemId,
    goalId: job.goalId,
    taskId: job.taskId,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    lastError: job.lastError ?? 'projection failed',
    updatedAt: job.updatedAt,
  };
}

/** Read the bridge state and summarise it for `kit taskview status`. */
export async function bridgeStatus(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<BridgeStatusReport> {
  const state = await loadBridgeState(projectRoot, env);
  const links = Object.values(state.links);
  const inbox = Object.values(state.inbox);
  const jobs = Object.values(state.outbox);
  const outbox = emptyOutboxCounts();
  for (const job of jobs) outbox[job.status] += 1;
  outbox.total = jobs.length;
  return {
    links: {
      total: links.length,
      active: links.filter((link) => link.status === 'active').length,
      invalidated: links.filter((link) => link.status === 'invalidated').length,
      staleProjection: links.filter(
        (link) =>
          link.status === 'active' && link.projection?.linkRevision !== link.revision,
      ).length,
    },
    inbox: {
      total: inbox.length,
      pending: inbox.filter((entry) => entry.status === 'pending').length,
      processed: inbox.filter((entry) => entry.status === 'processed').length,
    },
    outbox,
    deadLetters: deadLetterJobs(state).map(deadLetterSummary),
  };
}

export { OUTBOX_STATUSES };
