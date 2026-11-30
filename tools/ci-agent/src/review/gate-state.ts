// tools/ci-agent/src/review/gate-state.ts
//
// Gathers the review gate's inputs from GitHub: the PR, every check run and legacy commit status on
// its head, and the markers of reviews already posted. Checks that are still running are re-read
// for a bounded time, so a slow external check does not make an automatic review skip forever.

import { listCheckRuns, listCommitStatuses, listReviews, type CheckRun, type PullRequest } from '../github.js';
import { evaluateReviewGate, otherChecks, parseReviewMarkers, type GateDecision } from './gate.js';
import type { ReviewRequest } from './request.js';

/** The workflow job that runs the review; its own check never counts as "another check". */
export const DEFAULT_SELF_CHECKS: ReadonlyArray<string> = ['advisory review (Ollama Cloud)'];
export const DEFAULT_SKIP_LABEL = 'no-ai-review';

export interface GateConfig {
  readonly repo: string;
  readonly selfChecks: ReadonlyArray<string>;
  readonly skipLabel: string;
  readonly maxChangedLines?: number;
  readonly waitMs: number;
  readonly pollMs: number;
}

export interface GateDeps {
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
  readonly readChecks?: (sha: string) => Promise<CheckRun[]>;
}

function readInt(raw: string | undefined, name: string, fallback: number | undefined, max: number): number | undefined | string {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > max) return `${name} must be an integer from 0 to ${max}, got "${raw}"`;
  return n;
}

/**
 * How long the review waits for the model, in milliseconds, or an error message. The default leaves
 * room inside the job's 15-minute limit for the gate's 5-minute check wait and setup. A review of a
 * large diff by a thinking model can take minutes; a fixed 120s aborted reviews that were running.
 */
export function reviewTimeoutMsFromEnv(env: NodeJS.ProcessEnv): number | string {
  const raw = env.REVIEW_TIMEOUT_SECONDS;
  if (raw === undefined || raw.trim() === '') return 300_000;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 30 || n > 600) {
    return `REVIEW_TIMEOUT_SECONDS must be an integer from 30 to 600, got "${raw}"`;
  }
  return n * 1000;
}

/** Gate settings from the environment, or an error message. Malformed values never default silently. */
export function gateConfigFromEnv(env: NodeJS.ProcessEnv, repo: string): GateConfig | string {
  const wait = readInt(env.REVIEW_WAIT_SECONDS, 'REVIEW_WAIT_SECONDS', 300, 1800);
  const max = readInt(env.REVIEW_MAX_CHANGED_LINES, 'REVIEW_MAX_CHANGED_LINES', undefined, 1_000_000);
  if (typeof wait === 'string') return wait;
  if (typeof max === 'string') return max;
  const custom = (env.REVIEW_SELF_CHECKS ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '');
  return {
    repo,
    selfChecks: custom.length > 0 ? custom : DEFAULT_SELF_CHECKS,
    skipLabel: env.REVIEW_SKIP_LABEL?.trim() || DEFAULT_SKIP_LABEL,
    ...(max !== undefined ? { maxChangedLines: max } : {}),
    waitMs: (wait ?? 0) * 1000,
    pollMs: 20_000,
  };
}

async function headChecks(sha: string): Promise<CheckRun[]> {
  const [runs, statuses] = await Promise.all([listCheckRuns(sha), listCommitStatuses(sha)]);
  return [...runs, ...statuses];
}

/** Re-reads the head's checks until no other check is running, or `waitMs` is spent. */
export async function waitForChecks(sha: string, config: GateConfig, deps: GateDeps = {}): Promise<CheckRun[]> {
  const read = deps.readChecks ?? headChecks;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? Date.now;
  const deadline = now() + config.waitMs;
  let checks = await read(sha);
  while (otherChecks(checks, config.selfChecks).some((c) => c.status !== 'completed') && now() < deadline) {
    await sleep(config.pollMs);
    checks = await read(sha);
  }
  return checks;
}

const changedLines = (pr: PullRequest): { changedLines?: number } =>
  pr.additions === undefined && pr.deletions === undefined ? {} : { changedLines: (pr.additions ?? 0) + (pr.deletions ?? 0) };

/** Gathers the state and asks the gate. A PR that is already disqualified does not wait for checks. */
export async function decideReview(pr: PullRequest, request: ReviewRequest, config: GateConfig, deps: GateDeps = {}): Promise<GateDecision> {
  const disqualified = pr.state !== 'open' || pr.draft || pr.head.repo?.full_name !== config.repo;
  const waitConfig = disqualified ? { ...config, waitMs: 0 } : config;
  const [checks, reviews] = await Promise.all([waitForChecks(pr.head.sha, waitConfig, deps), listReviews(pr.number)]);
  return evaluateReviewGate({
    kind: request.kind,
    repo: config.repo,
    pr: {
      state: pr.state,
      draft: pr.draft,
      headSha: pr.head.sha,
      headRepo: pr.head.repo?.full_name,
      labels: (pr.labels ?? []).map((l) => l.name),
      ...changedLines(pr),
    },
    checks,
    selfChecks: config.selfChecks,
    reviewedHeads: parseReviewMarkers(reviews.map((r) => r.body)),
    skipLabel: config.skipLabel,
    ...(config.maxChangedLines !== undefined ? { maxChangedLines: config.maxChangedLines } : {}),
  });
}
