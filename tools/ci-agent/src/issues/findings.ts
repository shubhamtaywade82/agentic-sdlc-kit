// tools/ci-agent/src/issues/findings.ts
//
// Review findings that need addressing later become issues, so autofix (and a person) can pick them
// up. Only must-fix findings are filed; suggestions, questions and advice stay as PR comments. The
// key is derived from the file and the title, so a finding that persists across pushes is filed once,
// and a closed issue is never reopened.

import { createHash } from 'node:crypto';
import { createRepoIssue, ensureLabel, listRepoIssues } from '../github.js';
import type { ReviewResult, Severity } from '../schemas.js';

type Finding = ReviewResult['findings'][number];

export const FINDING_LABEL = 'ai-review-finding';
export const FINDING_CAP = 3;
const MARKER = /<!-- ci-agent-finding key=([0-9a-f]{16}) -->/;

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

export function keyFromFindingBody(body: string): string | undefined {
  return MARKER.exec(body)?.[1];
}

export interface PlannedFinding {
  readonly key: string;
  readonly finding: Finding;
}

/** Which must-fix findings to file now: most severe first, skipping keys already filed, capped. */
export function planFindingIssues(
  findings: ReadonlyArray<Finding>,
  existingKeys: ReadonlySet<string>,
  cap: number,
): { readonly create: PlannedFinding[]; readonly skipped: number } {
  const mustFix = findings
    .filter((f) => f.kind === 'must-fix')
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const create: PlannedFinding[] = [];
  let skipped = 0;
  for (const finding of mustFix) {
    const key = findingKey(finding.file, finding.title);
    if (existingKeys.has(key) || create.some((c) => c.key === key) || create.length >= cap) {
      skipped += 1;
      continue;
    }
    create.push({ key, finding });
  }
  return { create, skipped };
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
  const where = finding.line === undefined ? finding.file : `${finding.file}:${finding.line}`;
  const body = [
    '## Finding',
    '',
    `\`${where}\` at \`${input.headSha.slice(0, 7)}\`, found in #${input.prNumber} (${input.prTitle}) by the AI ${input.kind} review.`,
    '',
    finding.detail,
    ...(finding.suggestion === undefined ? [] : ['', `Suggested change: ${finding.suggestion}`]),
    '',
    '## Acceptance criteria',
    '',
    '- The code cited above no longer has this defect, or the author explains why it is not one.',
    '',
    '---',
    `Filed automatically from a must-fix review finding (severity ${finding.severity}). Autofix can pick this up by priority. A person merges any fix.`,
    '',
    `<!-- ci-agent-finding key=${key} -->`,
    '',
  ].join('\n');
  return {
    key,
    title: `[ai-review] ${finding.title}`.slice(0, 250),
    body,
    labels: [FINDING_LABEL, `priority:${PRIORITY[finding.severity]}`, `type:${input.kind}`],
  };
}

/** Files the must-fix findings of one review as issues. Returns how many were filed. */
export async function openFindingIssues(input: {
  readonly findings: ReadonlyArray<Finding>;
  readonly prNumber: number;
  readonly prTitle: string;
  readonly headSha: string;
  readonly kind: string;
}): Promise<{ readonly created: number; readonly skipped: number }> {
  const existing = await listRepoIssues('all', FINDING_LABEL);
  const existingKeys = new Set(existing.flatMap((i) => keyFromFindingBody(i.body) ?? []));
  const plan = planFindingIssues(input.findings, existingKeys, FINDING_CAP);
  const ensured = new Set<string>();
  for (const planned of plan.create) {
    const issue = renderFindingIssue({ ...input, finding: planned.finding });
    for (const label of issue.labels) {
      if (!ensured.has(label)) {
        await ensureLabel(label);
        ensured.add(label);
      }
    }
    await createRepoIssue({ title: issue.title, body: issue.body, labels: issue.labels });
  }
  return { created: plan.create.length, skipped: plan.skipped };
}
