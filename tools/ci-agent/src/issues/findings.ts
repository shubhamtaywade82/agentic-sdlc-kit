// tools/ci-agent/src/issues/findings.ts
//
// Review findings that need addressing later become issues, so autofix (and a person) can pick them
// up. Only must-fix findings are filed; suggestions, questions and advice stay as PR comments. A
// finding keeps one issue: the key is the file and the title, and a near-identical title on the same
// file counts as the same finding, since the model rewords a defect between pushes. A closed issue is
// never reopened.

import { createHash } from 'node:crypto';
import { createRepoIssue, ensureLabel, listRepoIssues } from '../github.js';
import type { ReviewResult, Severity } from '../schemas.js';

type Finding = ReviewResult['findings'][number];

export const FINDING_LABEL = 'ai-review-finding';
export const FINDING_CAP = 3;
const MARKER = /<!-- ci-agent-finding key=([0-9a-f]{16})(?: file=(\S*))? -->/;
/** Titles on the same file that share at least this much of their words are one finding. */
export const SIMILAR = 0.5;
const STOPWORDS: ReadonlySet<string> = new Set([
  'the',
  'and',
  'for',
  'with',
  'not',
  'from',
  'that',
  'this',
  'are',
  'was',
  'but',
  'into',
  'when',
]);

const PRIORITY: Readonly<Record<Severity, string>> = {
  critical: 'p0',
  high: 'p1',
  medium: 'p2',
  low: 'p3',
  info: 'p3',
};
const SEVERITY_ORDER: Readonly<Record<Severity, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export function findingKey(file: string, title: string): string {
  const normalized = title.trim().replace(/\s+/g, ' ').toLowerCase();
  return createHash('sha256').update(`${file}\u0000${normalized}`).digest('hex').slice(0, 16);
}

/**
 * Untrusted text (the PR title, the model's detail) is written into the body. A literal marker inside it
 * would be read back as this issue's key, so its comment opener is escaped. The agent's own marker is
 * then the only comment left in the body, and it is the only one the parser can see.
 */
function neutralise(text: string): string {
  return text.replace(/<!--/g, '&lt;!--');
}

export function keyFromFindingBody(body: string): string | undefined {
  return MARKER.exec(body)?.[1];
}

export function fileFromFindingBody(body: string): string | undefined {
  const encoded = MARKER.exec(body)?.[2];
  if (encoded === undefined) return undefined;
  // A hand-edited marker can hold a stray '%'. That must not abort filing for the whole review: the
  // key still matches, which is what dedupe relies on.
  try {
    return decodeURIComponent(encoded);
  } catch {
    return undefined;
  }
}

function wordsOf(title: string): Set<string> {
  const words = title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words);
}

/** Share of words two titles have in common (Jaccard), from 0 to 1. */
export function titleSimilarity(a: string, b: string): number {
  const wa = wordsOf(a);
  const wb = wordsOf(b);
  if (wa.size === 0 || wb.size === 0) return 0;
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / (wa.size + wb.size - shared);
}

/** A finding this repository already has an issue for, open or closed. */
export interface KnownFinding {
  readonly key: string;
  readonly file: string;
  readonly title: string;
}

export interface PlannedFinding {
  readonly key: string;
  readonly finding: Finding;
}

/**
 * Which must-fix findings to file now: most severe first, capped. A finding is skipped when its key is
 * already filed, or when a filed finding on the same file has nearly the same title.
 */
export function planFindingIssues(
  findings: ReadonlyArray<Finding>,
  known: ReadonlyArray<KnownFinding>,
  cap: number,
): {
  readonly create: PlannedFinding[];
  readonly skipped: number;
  readonly duplicates: DuplicateOf[];
} {
  const mustFix = findings
    .filter((f) => f.kind === 'must-fix')
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const create: PlannedFinding[] = [];
  const duplicates: DuplicateOf[] = [];
  let skipped = 0;
  for (const finding of mustFix) {
    const key = findingKey(finding.file, finding.title);
    const filed: KnownFinding[] = [
      ...known,
      ...create.map((c) => ({ key: c.key, file: c.finding.file, title: c.finding.title })),
    ];
    const match = filed.find(
      (k) =>
        k.key === key ||
        (k.file === finding.file && titleSimilarity(k.title, finding.title) >= SIMILAR),
    );
    if (match !== undefined) {
      // Logged so a dropped finding is visible: it is a near-duplicate of the title shown, not a silent loss.
      duplicates.push({ title: finding.title, matched: match.title });
      skipped += 1;
      continue;
    }
    if (create.length >= cap) {
      skipped += 1;
      continue;
    }
    create.push({ key, finding });
  }
  return { create, skipped, duplicates };
}

/** A must-fix finding that was not filed because a filed one has the same key, or a near-identical title. */
export interface DuplicateOf {
  readonly title: string;
  readonly matched: string;
}

export interface RenderedFindingIssue {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
}

export function renderFindingIssue(input: {
  readonly finding: Finding;
  readonly prNumber: number;
  readonly prTitle: string;
  readonly headSha: string;
  readonly kind: string;
}): RenderedFindingIssue {
  const { finding } = input;
  const key = findingKey(finding.file, finding.title);
  const where = neutralise(
    finding.line === undefined ? finding.file : `${finding.file}:${finding.line}`,
  );
  const body = [
    '## Finding',
    '',
    `\`${where}\` at \`${input.headSha.slice(0, 7)}\`, found in #${input.prNumber} (${neutralise(input.prTitle)}) by the AI ${input.kind} review.`,
    '',
    neutralise(finding.detail),
    ...(finding.suggestion === undefined
      ? []
      : ['', `Suggested change: ${neutralise(finding.suggestion)}`]),
    '',
    '## Acceptance criteria',
    '',
    '- The code cited above no longer has this defect, or the author explains why it is not one.',
    '',
    '---',
    `Filed automatically from a must-fix review finding (severity ${finding.severity}). Autofix can pick this up by priority. A person merges any fix.`,
    '',
    `<!-- ci-agent-finding key=${key} file=${encodeURIComponent(finding.file)} -->`,
    '',
  ].join('\n');
  return {
    key,
    title: `[ai-review] ${finding.title}`.slice(0, 250),
    body,
    labels: [FINDING_LABEL, `priority:${PRIORITY[finding.severity]}`, `type:${input.kind}`],
  };
}

/** Every finding issue in the repository, open or closed, as dedupe keys. */
async function listKnownFindings(): Promise<KnownFinding[]> {
  const existing = await listRepoIssues('all', FINDING_LABEL);
  return existing.flatMap((issue): KnownFinding[] => {
    const key = keyFromFindingBody(issue.body);
    if (key === undefined) return [];
    return [
      {
        key,
        file: fileFromFindingBody(issue.body) ?? '',
        title: issue.title.replace(/^\[ai-review\] /, ''),
      },
    ];
  });
}

/**
 * Files the must-fix findings of one review as issues. Each finding is checked against a fresh list
 * right before its create, so a review that finished meanwhile is seen. Narrows the list-then-create
 * window; GitHub has no uniqueness constraint on the marker, so it cannot close it entirely.
 */
export async function openFindingIssues(input: {
  readonly findings: ReadonlyArray<Finding>;
  readonly prNumber: number;
  readonly prTitle: string;
  readonly headSha: string;
  readonly kind: string;
}): Promise<{
  readonly created: number;
  readonly skipped: number;
  readonly duplicates: DuplicateOf[];
}> {
  const plan = planFindingIssues(input.findings, await listKnownFindings(), FINDING_CAP);
  const ensured = new Set<string>();
  const duplicates: DuplicateOf[] = [...plan.duplicates];
  let created = 0;
  for (const planned of plan.create) {
    const latest = await listKnownFindings();
    const recheck = planFindingIssues([planned.finding], latest, 1);
    if (recheck.create.length === 0) {
      // Filed by another review since the first list: reported the same way, not dropped silently.
      duplicates.push(...recheck.duplicates);
      continue;
    }
    const issue = renderFindingIssue({ ...input, finding: planned.finding });
    for (const label of issue.labels) {
      if (!ensured.has(label)) {
        await ensureLabel(label);
        ensured.add(label);
      }
    }
    await createRepoIssue({ title: issue.title, body: issue.body, labels: issue.labels });
    created += 1;
  }
  return { created, skipped: plan.skipped + (plan.create.length - created), duplicates };
}
