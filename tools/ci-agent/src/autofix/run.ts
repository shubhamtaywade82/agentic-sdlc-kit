// tools/ci-agent/src/autofix/run.ts
//
// The automatic-fix runner. It runs right after an advisory review posts, in the same process, and it is the only
// code in the review job that writes to the pull request. Order of operations, each a gate:
//   1. Re-read the pull request and its head: anything that changed since the review refuses the push.
//   2. Collect the proposed changes: tier 1 suggestions, then tier 0 formatting, each file checked against the
//      path policy and its file mode.
//   3. Run the full policy gate, with the real number of changes.
//   4. Build one commit on the reviewed head, and move the branch to it without force.
// The push uses the GitHub App token only, so it runs CI. The review itself keeps GITHUB_TOKEN.

import { parseUnifiedDiff, rightSideLines } from '../diff-parser.js';
import type { ReviewResult } from '../schemas.js';
import {
  createBlob,
  createCommit,
  createIssueComment,
  createTree,
  fetchFileContents,
  fileModeAt,
  getDefaultBranchName,
  getGitCommit,
  getPullRequest,
  listPullRequestCommitMessages,
  listPullRequestReviewStates,
  setAuthOverride,
  updateBranchRef,
  type TreeEntry,
} from '../github.js';
import { FormatterSession, formatSettings } from './format.js';
import {
  AUTOFIX_MARKER,
  DEFAULT_ALLOW_PATHS,
  MAX_AUTOFIX_BYTES,
  MAX_AUTOFIX_FILES,
  applyLineEdits,
  autoFixGate,
  autofixCommitMessage,
  pathDecision,
  suggestionEdits,
} from './policy.js';

/** Formatter outcomes not worth reporting: the file was already clean, or the formatter does not handle it. */
const ORDINARY_FORMAT_OUTCOMES: ReadonlySet<string> = new Set([
  'already formatted',
  'not a file type the formatter handles',
]);

export interface AutoFixSettings {
  readonly enabled: boolean;
  readonly maxCommits: number;
  readonly allowPaths: readonly string[];
}

/** Settings from the environment. Off unless AI_AUTOFIX_ENABLED is exactly "true". Malformed values are errors. */
export function autoFixSettingsFromEnv(env: NodeJS.ProcessEnv): AutoFixSettings | string {
  const rawMax = (env.AI_AUTOFIX_MAX_COMMITS ?? '').trim();
  const maxCommits = rawMax === '' ? 2 : Number(rawMax);
  if (!Number.isInteger(maxCommits) || maxCommits < 1 || maxCommits > 10) {
    return `AI_AUTOFIX_MAX_COMMITS must be an integer from 1 to 10, got "${rawMax}"`;
  }
  const rawAllow = (env.AI_AUTOFIX_ALLOW_PATHS ?? '').trim();
  const allowPaths =
    rawAllow === ''
      ? [...DEFAULT_ALLOW_PATHS]
      : rawAllow
          .split(',')
          .map((p) => p.trim())
          .filter((p) => p !== '');
  return { enabled: env.AI_AUTOFIX_ENABLED === 'true', maxCommits, allowPaths };
}

export interface AutoFixRequest {
  readonly prNumber: number;
  readonly repo: string;
  /** The head the review read; the push is refused if the PR's head has moved since. */
  readonly reviewedSha: string;
  readonly diff: string;
  readonly findings: readonly ReviewResult['findings'][number][];
  /** The GitHub App installation token. Without it nothing is pushed. */
  readonly appToken: string | null;
}

export interface AutoFixOutcome {
  readonly pushed: boolean;
  readonly commitSha?: string;
  readonly applied: string[];
  readonly reasons: string[];
}

const skip = (reasons: string[]): AutoFixOutcome => ({ pushed: false, applied: [], reasons });

export async function runAutoFix(
  req: AutoFixRequest,
  settings: AutoFixSettings,
): Promise<AutoFixOutcome> {
  if (!settings.enabled)
    return skip(['automatic fixes are disabled (AI_AUTOFIX_ENABLED is not true)']);
  if (req.appToken === null || req.appToken === '') {
    return skip(['no GitHub App token: a push with GITHUB_TOKEN would not run CI on the fix']);
  }

  const defaultBranch = await getDefaultBranchName();
  const pr = await getPullRequest(req.prNumber);
  // Refused before any commit is read: a fork's head commit lives in the fork, which this repository cannot fetch.
  if (pr.head.repo?.full_name?.toLowerCase() !== req.repo.toLowerCase()) {
    return skip([
      `the pull request head is from ${pr.head.repo?.full_name ?? 'an unknown repository'}, not ${req.repo}`,
    ]);
  }
  const reviews = await listPullRequestReviewStates(req.prNumber);
  const headCommit = await getGitCommit(pr.head.sha);
  const commitMessages = await listPullRequestCommitMessages(req.prNumber);
  const autofixCommits = commitMessages.filter((m) => m.includes(AUTOFIX_MARKER)).length;
  const base = {
    enabled: settings.enabled,
    hasAppToken: true,
    repo: req.repo,
    defaultBranch,
    reviewedSha: req.reviewedSha,
    pr: {
      state: pr.state,
      draft: pr.draft,
      headRef: pr.head.ref,
      headSha: pr.head.sha,
      headRepo: pr.head.repo?.full_name,
      labels: (pr.labels ?? []).map((l) => l.name),
    },
    headCommitMessage: headCommit.message ?? '',
    autofixCommits,
    maxCommits: settings.maxCommits,
    humanApproved: reviews.some((r) => r.state === 'APPROVED' && !r.fromBot),
  };

  // Structural refusals first, so a skip costs no file reads.
  const early = autoFixGate({ ...base, proposedChanges: 1 });
  if (early.reasons.length > 0) return skip(early.reasons);

  const suggestion = suggestionEdits(req.findings, settings.allowPaths);
  const reasons: string[] = [...suggestion.skipped.map((s) => `not applied: ${s}`)];
  const changes: Array<{ path: string; content: string; note: string }> = [];
  const parsedDiff = parseUnifiedDiff(req.diff);
  const diffPaths = parsedDiff.filter((f) => !f.isBinary).map((f) => f.path);
  // The model names each suggestion's file and line. Only a line this diff shows, in a file it changes, can be edited;
  // anything the review never saw is never fetched or written.
  const inDiff = new Set(diffPaths);
  const shownLines = new Map(parsedDiff.map((f) => [f.path, rightSideLines(f)] as const));
  const suggestedInDiff = suggestion.edits.filter((e) => {
    if (!inDiff.has(e.path)) {
      reasons.push(`not applied: ${e.path} is not in this pull request's diff`);
      return false;
    }
    if (!shownLines.get(e.path)?.has(e.line)) {
      reasons.push(`not applied: line ${e.line} of ${e.path} is not a line this pull request's diff shows`);
      return false;
    }
    return true;
  });
  const candidatePaths = [...new Set([...suggestedInDiff.map((e) => e.path), ...diffPaths])];

  // Tier 0 needs the default branch's formatter configuration. Without it, nothing is formatted.
  const configJson = await fetchFileContents('.prettierrc.json', defaultBranch);
  const ignoreText = await fetchFileContents('.prettierignore', defaultBranch);
  const format = formatSettings(configJson, ignoreText);
  const session = format.ok ? await FormatterSession.open(format) : null;
  if (!format.ok) reasons.push(`formatting skipped: ${format.reason}`);

  try {
    for (const path of candidatePaths) {
      const decision = pathDecision(path, settings.allowPaths);
      if (!decision.allowed) continue;
      const original = await fetchFileContents(path, pr.head.sha);
      if (original === null) continue;
      const mode = await fileModeAt(pr.head.sha, path);
      if (mode !== '100644') {
        reasons.push(`${path}: file mode ${mode ?? 'unknown'} is not a plain file; left unchanged`);
        continue;
      }

      const edits = suggestedInDiff.filter((e) => e.path === path);
      const edited = applyLineEdits(original, edits);
      for (const rejected of edited.rejected) reasons.push(`${path}: ${rejected}`);
      const notes: string[] = [];
      if (edited.applied > 0) notes.push(`applied ${edited.applied} suggestion(s)`);

      let finalContent = edited.content;
      if (session !== null) {
        const formatted = await session.format(path, edited.content);
        if (formatted.changed) {
          finalContent = formatted.content;
          notes.push('formatted with the repository configuration');
        } else if (!ORDINARY_FORMAT_OUTCOMES.has(formatted.reason)) {
          reasons.push(`${path}: formatting not applied (${formatted.reason})`);
        }
      }
      if (finalContent !== original)
        changes.push({ path, content: finalContent, note: notes.join(', ') });
    }
  } finally {
    if (session !== null) await session.close();
  }

  if (changes.length === 0) return skip([...reasons, 'there is nothing to change']);
  if (changes.length > MAX_AUTOFIX_FILES) {
    return skip([
      ...reasons,
      `${changes.length} files would change; the limit is ${MAX_AUTOFIX_FILES}`,
    ]);
  }
  // Bytes, not UTF-16 units: a multibyte file can be several times larger on the wire than its length suggests.
  const bytes = changes.reduce((sum, c) => sum + Buffer.byteLength(c.content, 'utf8'), 0);
  if (bytes > MAX_AUTOFIX_BYTES)
    return skip([...reasons, `${bytes} bytes would change; the limit is ${MAX_AUTOFIX_BYTES}`]);

  const decision = autoFixGate({ ...base, proposedChanges: changes.length });
  if (!decision.run) return skip([...reasons, ...decision.reasons]);

  // The only write: one commit on the reviewed head, then a non-forced move of the branch, both as the App.
  const summary = changes.map((c) => `${c.path}: ${c.note}`);
  setAuthOverride(req.appToken);
  try {
    const entries: TreeEntry[] = [];
    for (const change of changes) {
      const sha = await createBlob(change.content);
      entries.push({ path: change.path, mode: '100644', type: 'blob', sha });
    }
    const treeSha = await createTree(headCommit.tree.sha, entries);
    const commitSha = await createCommit(autofixCommitMessage(pr.head.sha, summary), treeSha, [
      pr.head.sha,
    ]);
    // A person may approve while the fixes are being prepared. The ref move would dismiss that approval, so the
    // reviews are read again immediately before it, and nothing moves if one has appeared. The read uses the
    // default token: the App token is for writes only.
    setAuthOverride(null);
    const latestReviews = await listPullRequestReviewStates(req.prNumber);
    if (latestReviews.some((r) => r.state === 'APPROVED' && !r.fromBot)) {
      return skip([
        ...reasons,
        'a person approved this pull request while the fixes were prepared; nothing was pushed',
      ]);
    }
    setAuthOverride(req.appToken);
    await updateBranchRef(pr.head.ref, commitSha);
    await createIssueComment(
      req.prNumber,
      [
        `Applied automatic fixes in \`${commitSha.slice(0, 7)}\` (advisory policy, no approval or merge):`,
        ...summary.map((s) => `- ${s}`),
        '',
        'A person reviews this commit and may revert it. The policy is in `tools/ci-agent/src/autofix/policy.ts`.',
      ].join('\n'),
    );
    return { pushed: true, commitSha, applied: summary, reasons };
  } finally {
    setAuthOverride(null);
  }
}
