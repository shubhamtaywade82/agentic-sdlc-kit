// tools/ci-agent/src/issues/repair.ts
//
// Which reported issue autofix works on, and in what order. Any open issue is eligible, whoever
// reported it, so the order matters: priority label first, then severity label, then oldest first.
// Eligibility is about state and history only. Every repair still ends in a draft PR, which a person
// merges, and every edit still passes the path policy and the exact-match verification.

import type { RepoIssue } from '../github.js';

/** Attempts per issue, counted from this agent's own attempt markers on the issue. */
export const REPAIR_ATTEMPT_CAP = 2;

/** Labels a maintainer puts on an issue to take it out of autofix's queue. */
export const EXCLUDED_LABELS: ReadonlyArray<string> = [
  'wontfix',
  'duplicate',
  'invalid',
  'question',
  'blocked',
  'no-auto-fix',
];

const SEVERITY_RANK: Readonly<Record<string, number>> = { critical: 0, high: 1, medium: 2, low: 3 };
const UNRANKED = 4;

/** 0 is most urgent. Issues with no priority or severity label rank after every labelled one. */
export function priorityRank(labels: ReadonlyArray<string>): number {
  const priority = labels.find((l) => /^priority:p[0-3]$/.test(l));
  if (priority !== undefined) return Number(priority.slice('priority:p'.length));
  const severity = labels.find((l) => l.startsWith('severity:'));
  if (severity !== undefined) {
    const rank = SEVERITY_RANK[severity.slice('severity:'.length)];
    if (rank !== undefined) return rank;
  }
  return UNRANKED;
}

/** Priority, then oldest first, then issue number, so the order is deterministic. */
export function rankIssues(issues: ReadonlyArray<RepoIssue>): RepoIssue[] {
  return [...issues].sort(
    (a, b) =>
      priorityRank(a.labels) - priorityRank(b.labels) ||
      a.created_at.localeCompare(b.created_at) ||
      a.number - b.number,
  );
}

export type Eligibility = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export function eligibility(
  issue: RepoIssue,
  state: { readonly attempts: number; readonly openFixPr: boolean },
): Eligibility {
  const excluded = issue.labels.find((l) => EXCLUDED_LABELS.includes(l));
  if (excluded !== undefined) return { ok: false, reason: `labelled '${excluded}'` };
  if (state.openFixPr) return { ok: false, reason: 'a fix PR for this issue is already open' };
  if (state.attempts >= REPAIR_ATTEMPT_CAP) {
    return {
      ok: false,
      reason: `attempt cap reached (${state.attempts} of ${REPAIR_ATTEMPT_CAP})`,
    };
  }
  return { ok: true };
}

/**
 * A fix branch unique to one run. A branch left by a run that died must never block a later attempt,
 * so the name carries the run id, and the attempt number only orders the attempts.
 */
export function fixBranchFor(issueNumber: number, attempt: number, unique: string): string {
  return `ai-autofix/issue-${issueNumber}-attempt-${attempt}-${unique}`;
}

export function hasOpenFixPr(issueNumber: number, openHeadRefs: ReadonlyArray<string>): boolean {
  return openHeadRefs.some((ref) => ref.startsWith(`ai-autofix/issue-${issueNumber}-`));
}

export type AttemptOutcome = 'started' | 'pr' | 'no-patch' | 'error';

/**
 * Written as soon as an attempt starts, and updated with its outcome. A run that dies, or times out,
 * before it finishes still leaves a 'started' marker, so the attempt counts toward the cap.
 */
export function attemptMarker(
  issueNumber: number,
  attempt: number,
  outcome: AttemptOutcome,
): string {
  return `<!-- ai-autofix issue=${issueNumber} attempt=${attempt} outcome=${outcome} -->`;
}

/** Attempts so far: the highest attempt number this agent has recorded on the issue. */
export function countAttempts(issueNumber: number, comments: ReadonlyArray<string>): number {
  const marker = new RegExp(
    `<!-- ai-autofix issue=${issueNumber} attempt=(\\d+) outcome=[a-z-]+ -->`,
    'g',
  );
  let highest = 0;
  for (const body of comments) {
    for (const match of body.matchAll(marker)) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}
