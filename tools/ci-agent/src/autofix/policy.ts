// tools/ci-agent/src/autofix/policy.ts
//
// The automatic-fix policy: which review findings may be pushed to the pull request they were reported on, and
// what must hold before any push happens. Pure: no I/O, so every rule is testable offline. Two tiers only:
//   tier 0 - formatting by the repository's own prettier configuration (no model involved);
//   tier 1 - a one-line suggestion the model proposed, on a low-risk finding (low or info severity).
// Logic, must-fix and anything else stays a comment or an issue for a person. A push never approves or merges.

import type { ReviewResult } from '../schemas.js';

export const AUTOFIX_MARKER = 'ci-agent-autofix:';
export const NO_AUTOFIX_LABEL = 'no-auto-fix';
export const MAX_AUTOFIX_FILES = 5;
export const MAX_AUTOFIX_BYTES = 120_000;

/** Where automatic changes may land. Everything outside this list is a comment, not a commit. */
export const DEFAULT_ALLOW_PATHS: readonly string[] = [
  'packages/*/src/**',
  'packages/*/test/**',
  'tools/ci-agent/src/**',
  'tools/ci-agent/test/**',
  'docs/**',
];

/** Never changed automatically, whatever the allow list says: workflows, lockfiles, secrets, migrations. */
export const ALWAYS_DENY: readonly string[] = [
  '.github/**',
  '**/*.lock',
  '**/package-lock.json',
  '**/pnpm-lock.yaml',
  '**/yarn.lock',
  '**/.env*',
  '**/*secret*',
  '**/credentials*',
  '**/migrations/**',
];

const LOW_RISK_SEVERITIES = new Set(['low', 'info']);

// Glob to regular expression: a double star crosses directories, a single star does not, and a double star
// followed by a slash may match no directory at all.
export function globToRegExp(glob: string): RegExp {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob.charAt(i);
    if (c === '*') {
      if (glob.charAt(i + 1) === '*') {
        i += 1;
        if (glob.charAt(i + 1) === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
    } else if (c === '?') {
      out += '[^/]';
    } else {
      out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

export type PathDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: string };

export function pathDecision(path: string, allow: readonly string[]): PathDecision {
  if (
    path.startsWith('/') ||
    path.split('/').includes('..') ||
    path.includes('\0') ||
    path.includes('\\')
  ) {
    return { allowed: false, reason: 'not a canonical repository path' };
  }
  if (ALWAYS_DENY.some((glob) => globToRegExp(glob).test(path))) {
    return { allowed: false, reason: 'matches the always-deny rules' };
  }
  if (!allow.some((glob) => globToRegExp(glob).test(path))) {
    return { allowed: false, reason: 'not covered by the auto-fix allow list' };
  }
  return { allowed: true };
}

export interface SuggestionEdit {
  readonly path: string;
  /** The anchored line in the head commit (1-based). */
  readonly line: number;
  readonly replacement: string;
  /** The text the review anchored to. The edit is applied only while the head line still holds it. */
  readonly current: string;
  readonly title: string;
}

/**
 * Tier 1: the one-line suggestions that qualify. A suggestion qualifies only when it is a single line on a
 * low-risk finding, anchored to a real line, in an allowed path, and not a duplicate of another edit.
 */
export function suggestionEdits(
  findings: readonly ReviewResult['findings'][number][],
  allow: readonly string[],
): { readonly edits: SuggestionEdit[]; readonly skipped: string[] } {
  const edits: SuggestionEdit[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const f of findings) {
    if (f.kind !== 'suggestion') continue;
    if (!LOW_RISK_SEVERITIES.has(f.severity)) {
      skipped.push(`${f.title}: severity ${f.severity} is not low risk`);
      continue;
    }
    if (f.line === undefined || f.replacement === undefined) {
      skipped.push(`${f.title}: no anchored line and replacement`);
      continue;
    }
    if (f.current === undefined) {
      skipped.push(`${f.title}: no current text of the anchored line, so the edit cannot be checked`);
      continue;
    }
    if (/[\r\n]/.test(f.replacement) || f.replacement.includes('```')) {
      skipped.push(`${f.title}: the replacement is not a single plain line`);
      continue;
    }
    const decision = pathDecision(f.file, allow);
    if (!decision.allowed) {
      skipped.push(`${f.title}: ${f.file} ${decision.reason}`);
      continue;
    }
    const key = `${f.file}:${f.line}`;
    if (seen.has(key)) {
      skipped.push(`${f.title}: a second edit to ${key} is refused`);
      continue;
    }
    seen.add(key);
    edits.push({
      path: f.file,
      line: f.line,
      replacement: f.replacement,
      current: f.current,
      title: f.title,
    });
  }
  return { edits, skipped };
}

/**
 * Replaces whole lines. Edits apply from the bottom up, so earlier line numbers stay valid. A file containing any
 * carriage return is refused outright: splitting on LF alone would fold a CR-delimited run into one line, and a
 * single-line replacement would then silently remove the rest of that run.
 */
export function applyLineEdits(
  content: string,
  edits: ReadonlyArray<{ readonly line: number; readonly replacement: string; readonly current: string }>,
): { readonly content: string; readonly applied: number; readonly rejected: string[] } {
  if (content.includes('\r')) {
    return { content, applied: 0, rejected: edits.map((e) => `line ${e.line}: file has carriage returns, refused`) };
  }
  const lines = content.split('\n');
  const rejected: string[] = [];
  let applied = 0;
  for (const edit of [...edits].sort((a, b) => b.line - a.line)) {
    if (edit.line < 1 || edit.line > lines.length) {
      rejected.push(`line ${edit.line}: outside the file`);
      continue;
    }
    // A line that moved or changed since the review is left alone: the anchor no longer names what the model saw.
    const current = lines[edit.line - 1] ?? '';
    if (current.trimEnd() !== edit.current.trimEnd()) {
      rejected.push(`line ${edit.line}: the line no longer holds the text the review anchored to`);
      continue;
    }
    lines[edit.line - 1] = edit.replacement;
    applied += 1;
  }
  return { content: lines.join('\n'), applied, rejected };
}

export interface AutoFixGateInput {
  readonly enabled: boolean;
  readonly hasAppToken: boolean;
  readonly repo: string;
  readonly defaultBranch: string;
  /** The head the review read. The push is refused if the PR's head has moved since. */
  readonly reviewedSha: string;
  readonly pr: {
    readonly state: string;
    readonly draft: boolean;
    readonly headRef: string;
    readonly headSha: string;
    readonly headRepo: string | undefined;
    readonly labels: readonly string[];
  };
  /** The message of the commit at the head. A commit this policy made is never fixed again. */
  readonly headCommitMessage: string;
  /** Automatic commits already on this pull request. */
  readonly autofixCommits: number;
  readonly maxCommits: number;
  /** A person has approved the PR. A push could dismiss that approval, so nothing is pushed. */
  readonly humanApproved: boolean;
  readonly proposedChanges: number;
}

export interface AutoFixGateDecision {
  readonly run: boolean;
  readonly reasons: string[];
}

/** Every precondition for pushing, collected so a skip explains itself. No bypass. */
export function autoFixGate(input: AutoFixGateInput): AutoFixGateDecision {
  const reasons: string[] = [];
  if (!input.enabled) reasons.push('automatic fixes are disabled (AI_AUTOFIX_ENABLED is not true)');
  if (!input.hasAppToken)
    reasons.push('no GitHub App token: a push with GITHUB_TOKEN would not run CI on the fix');
  if (input.pr.state !== 'open') reasons.push(`the PR is ${input.pr.state}`);
  if (input.pr.draft) reasons.push('the PR is a draft');
  if (input.pr.headRepo !== input.repo) reasons.push('the head is not from this repository');
  if (input.pr.headRef === input.defaultBranch) reasons.push('the head is the default branch');
  if (input.pr.labels.includes(NO_AUTOFIX_LABEL))
    reasons.push(`the PR has the ${NO_AUTOFIX_LABEL} label`);
  if (input.pr.headSha !== input.reviewedSha)
    reasons.push('the head moved after the review read it');
  if (input.headCommitMessage.includes(AUTOFIX_MARKER))
    reasons.push('the head commit is an automatic fix');
  if (input.autofixCommits >= input.maxCommits) {
    reasons.push(
      `automatic commits reached the limit (${input.autofixCommits} of ${input.maxCommits})`,
    );
  }
  if (input.humanApproved)
    reasons.push('a person has approved the PR; a push could dismiss that approval');
  if (input.proposedChanges === 0) reasons.push('there is nothing to change');
  return { run: reasons.length === 0, reasons };
}

/** The commit message. The marker lets the policy recognise its own commits. */
export function autofixCommitMessage(headSha: string, summary: string[]): string {
  return [
    'fix: apply automated review suggestions and formatting',
    '',
    ...summary.map((s) => `- ${s}`),
    '',
    'Made automatically under the auto-fix policy of the advisory review. A person reviews it and may revert it.',
    `${AUTOFIX_MARKER} head=${headSha}`,
  ].join('\n');
}
