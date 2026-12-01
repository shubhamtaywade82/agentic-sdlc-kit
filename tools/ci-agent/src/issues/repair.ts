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

/**
 * 0 is most urgent. Issues with no priority or severity label rank after every labelled one. An issue
 * carrying two priority labels ranks by the more urgent one, so label order from the API never decides.
 */
export function priorityRank(labels: ReadonlyArray<string>): number {
  const priorities = labels
    .filter((l) => /^priority:p[0-3]$/.test(l))
    .map((l) => Number(l.slice('priority:p'.length)));
  if (priorities.length > 0) return Math.min(...priorities);
  const severities = labels.flatMap((l) => {
    const rank = SEVERITY_RANK[l.slice('severity:'.length)];
    return l.startsWith('severity:') && rank !== undefined ? [rank] : [];
  });
  return severities.length > 0 ? Math.min(...severities) : UNRANKED;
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

// A keyword is broken only when a reference follows it, so commit subjects ("fix: handle null"), prose and file
// paths with no reference after them are left as written. Every keyword followed by a reference is broken,
// whatever precedes it: "auto-fixes #12", "x.fixes #12" and "a.fixes#12" may close on GitHub too, and a
// zero-width break is the safe side of not knowing. That includes a keyword inside a URL path that a reference
// follows ("https://example.com/fixes#12"): the link still reads the same. A bare github.com issue URL is a
// reference as well.
const CLOSING_KEYWORD =
  /(close[sd]?|fix(?:e[sd])?|resolve[sd]?)(?=\s*:?\s*(?:#\d|GH-\d|[\w.-]+\/[\w.-]+#\d|https?:\/\/|github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d))/gi;

/**
 * Model text is written into commits and PR bodies. A closing keyword ("Fixes", "closes") followed by a reference
 * closes that issue when a person merges the PR. Rather than chase each reference form (#N, owner/repo#N, an issue
 * URL, a comma-separated list), the keyword itself is broken with a zero-width space. Then no form after it closes
 * anything, and the text still reads the same. Our own "Fixes #N" is added after this runs, so it is untouched.
 */
export function neutraliseClosingKeywords(text: string): string {
  return text.replace(CLOSING_KEYWORD, (word) => `${word.slice(0, 2)}\u200b${word.slice(2)}`);
}

/**
 * The commit message of a repair. Model text is neutralised here, and the closing keyword this agent adds comes after
 * it, never before: a keyword directly followed by model-written text is the one shape neutralisation cannot judge,
 * because the reference it precedes may be the model's own.
 */
export function repairCommitMessage(input: {
  readonly issueNumber: number;
  readonly title: string;
  readonly body: string;
  readonly footer: string;
}): string {
  return [
    neutraliseClosingKeywords(input.title),
    '',
    neutraliseClosingKeywords(input.body),
    '',
    `Fixes #${input.issueNumber}`,
    '',
    input.footer,
  ].join('\n');
}

/**
 * The draft PR body of a repair. Every model-written part is neutralised: the body, each edit's explanation and each
 * rejection reason. The closing keyword comes after the model body, as in the commit message.
 */
export function repairPrBody(input: {
  readonly issueNumber: number;
  readonly body: string;
  readonly edits: ReadonlyArray<{ readonly path: string; readonly explanation: string }>;
  readonly rejected: ReadonlyArray<{ readonly path: string; readonly reason: string }>;
  readonly footer: string;
}): string {
  const applied = input.edits.map((e) => `- \`${e.path}\`: ${e.explanation}`).join('\n');
  const rejected = input.rejected.map((r) => `- \`${r.path}\`: ${r.reason}`).join('\n');
  return [
    neutraliseClosingKeywords(input.body),
    '',
    `Fixes #${input.issueNumber}`,
    '',
    '### Applied edits',
    neutraliseClosingKeywords(applied),
    input.rejected.length > 0
      ? `\n### Rejected by policy or verification (not applied)\n${neutraliseClosingKeywords(rejected)}`
      : '',
    '',
    '---',
    input.footer,
  ]
    .filter((s) => s !== '')
    .join('\n');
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

/**
 * Attempts so far: the highest attempt number this agent has recorded on the issue. Only bot-authored
 * comments count. Anyone who can comment on an issue can type a marker, and an invented one must not
 * exhaust the cap and silence repairs for that issue.
 */
export function countAttempts(
  issueNumber: number,
  comments: ReadonlyArray<{ readonly body: string; readonly fromBot: boolean }>,
): number {
  const marker = new RegExp(
    `<!-- ai-autofix issue=${issueNumber} attempt=(\\d+) outcome=[a-z-]+ -->`,
    'g',
  );
  let highest = 0;
  for (const { body, fromBot } of comments) {
    if (!fromBot) continue;
    for (const match of body.matchAll(marker)) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}
