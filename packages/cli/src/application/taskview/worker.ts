// packages/cli/src/application/taskview/worker.ts
//
// Outbox worker: claims due projection jobs one at a time, runs each through
// the projection attempt, and reports counts by outcome. Retries stay queued
// with backoff; exhausted or terminal failures remain visible as dead letters.

import { claimDueJob } from './outbox.js';
import type { JobAttemptOutcome, JobAttemptResult, ProjectOptions } from './projection.js';
import { projectClaimedJob } from './projection-attempt.js';

export interface DrainSummary {
  readonly processed: number;
  readonly succeeded: number;
  readonly skipped: number;
  readonly retried: number;
  readonly deadLettered: number;
  readonly cancelled: number;
  readonly superseded: number;
}

export function emptyDrainSummary(): DrainSummary {
  return {
    processed: 0,
    succeeded: 0,
    skipped: 0,
    retried: 0,
    deadLettered: 0,
    cancelled: 0,
    superseded: 0,
  };
}

export interface DrainOptions extends ProjectOptions {
  readonly maxJobs?: number;
  readonly leaseMs?: number;
}

const COUNTER_BY_OUTCOME: Record<JobAttemptOutcome, keyof DrainSummary> = {
  succeeded: 'succeeded',
  'retry-scheduled': 'retried',
  'dead-lettered': 'deadLettered',
  cancelled: 'cancelled',
  superseded: 'superseded',
};

function addAttempt(summary: DrainSummary, result: JobAttemptResult): DrainSummary {
  const counter =
    result.outcome === 'succeeded' && result.skipped
      ? 'skipped'
      : COUNTER_BY_OUTCOME[result.outcome];
  return {
    ...summary,
    processed: summary.processed + 1,
    [counter]: summary[counter] + 1,
  };
}

/** Claim and process due projection jobs once; failures schedule retries or dead-letter. */
export async function drainOutbox(
  projectRoot: string,
  options: DrainOptions = {},
): Promise<DrainSummary> {
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const maxJobs = options.maxJobs ?? 100;
  let summary = emptyDrainSummary();
  for (let index = 0; index < maxJobs; index += 1) {
    const claimed = await claimDueJob(projectRoot, env, {
      now,
      leaseMs: options.leaseMs,
    });
    if (claimed === null) break;
    const result = await projectClaimedJob(projectRoot, claimed, { ...options, env, now });
    summary = addAttempt(summary, result);
  }
  return summary;
}
