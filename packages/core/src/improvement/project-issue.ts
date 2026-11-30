// packages/core/src/improvement/project-issue.ts
//
// Project-target issues (ADR-0028 §7, §8, §9, P2.3). A finding group becomes one issue in the
// user's own repository. The body holds the rule, the path, the locations and acceptance criteria,
// never the matched value. A hidden marker carries the issue key, so a later sync finds the issue
// again instead of filing a duplicate. Planning is pure: the CLI performs the writes.
import type { FindingGroup, FindingSeverity } from '@agentic-sdlc-kit/contracts';
import { guardEgress, type EgressVerdict } from './egress.js';

/** Every synced issue carries it; sync finds its own issues by this label. */
export const DISCOVERED_LABEL = 'sdlc:discovered';
const MAX_LOCATIONS = 20;
const MARKER = /<!-- kit-improve:project key=([0-9a-f]{16}) -->/;

const PRIORITY: Readonly<Record<FindingSeverity, string>> = {
  critical: 'p0',
  high: 'p1',
  medium: 'p2',
  low: 'p3',
};

export interface ProjectIssueDraft {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly labels: ReadonlyArray<string>;
}

const isSecret = (rule: string): boolean => rule.startsWith('secret-');

function locationTable(g: FindingGroup): string[] {
  const rows = g.locations.slice(0, MAX_LOCATIONS).map((l) => `| ${l.line} | ${l.column} |`);
  const more = g.locations.length - MAX_LOCATIONS;
  return [
    '| Line | Column |',
    '| --- | --- |',
    ...rows,
    ...(more > 0 ? ['', `...and ${more} more.`] : []),
  ];
}

function remedy(g: FindingGroup): string[] {
  if (isSecret(g.rule)) {
    return [
      '- Rotate the credential first: treat it as exposed if this file was ever pushed.',
      '- Remove it from the file, and read it from the environment or a secret manager instead.',
    ];
  }
  return [
    '- Remove the personal data, or replace it with an obviously fake placeholder.',
    '- If the file is a deliberate test fixture, add it to `.ai-kit/scan-ignore` instead.',
  ];
}

function criteria(g: FindingGroup): string[] {
  const scan = `- \`kit improve scan --target project\` reports no \`${g.rule}\` finding in \`${g.path}\`.`;
  return isSecret(g.rule) ? [scan, '- The exposed credential has been rotated.'] : [scan];
}

const FOOTER = [
  '---',
  '',
  'Filed by `kit improve issues --target project --sync` (ADR-0028). Later runs update it in place,',
  `and none closes it. Keep the \`${DISCOVERED_LABEL}\` label: sync finds this issue by it.`,
];

function issueBody(g: FindingGroup): string {
  return [
    '## Finding',
    '',
    `\`kit improve scan --target project\` reports **${g.rule}** (${g.severity}) in \`${g.path}\`: ${g.count} occurrence(s).`,
    'The matched values are not shown here, by design. Run the scan locally to see them.',
    '',
    ...locationTable(g),
    '',
    '## What to do',
    '',
    ...remedy(g),
    '',
    '## Acceptance criteria',
    '',
    ...criteria(g),
    '',
    ...FOOTER,
    '',
    `<!-- kit-improve:project key=${g.key} -->`,
    '',
  ].join('\n');
}

export function renderProjectIssue(g: FindingGroup): ProjectIssueDraft {
  const labels = [
    DISCOVERED_LABEL,
    `priority:${PRIORITY[g.severity]}`,
    `type:${isSecret(g.rule) ? 'security' : 'privacy'}`,
  ];
  return { key: g.key, title: `[kit-improve] ${g.rule} in ${g.path}`, body: issueBody(g), labels };
}

export function keyFromBody(body: string): string | undefined {
  return MARKER.exec(body)?.[1];
}

export interface ExistingIssue {
  readonly number: number;
  readonly state: 'open' | 'closed';
  readonly body: string;
  readonly url: string;
}

interface Linked {
  readonly key: string;
  readonly title: string;
  readonly issue: number;
  readonly url: string;
}

export type SyncAction =
  | {
      readonly kind: 'create';
      readonly key: string;
      readonly title: string;
      readonly draft: ProjectIssueDraft;
    }
  | ({ readonly kind: 'update'; readonly draft: ProjectIssueDraft } & Linked)
  | ({ readonly kind: 'unchanged' | 'closed' | 'stale' } & Linked)
  | {
      readonly kind: 'blocked';
      readonly key: string;
      readonly title: string;
      readonly rules: ReadonlyArray<string>;
    };

/** One issue per key: an open one wins over a closed one, then the oldest. */
function indexByKey(existing: ReadonlyArray<ExistingIssue>): Map<string, ExistingIssue> {
  const byKey = new Map<string, ExistingIssue>();
  const ordered = [...existing].sort((a, b) =>
    a.state === b.state ? a.number - b.number : a.state === 'open' ? -1 : 1,
  );
  for (const issue of ordered) {
    const key = keyFromBody(issue.body);
    if (key !== undefined && !byKey.has(key)) byKey.set(key, issue);
  }
  return byKey;
}

const normalize = (s: string): string => s.replace(/\r\n/g, '\n').trimEnd();

function actionFor(
  draft: ProjectIssueDraft,
  found: ExistingIssue | undefined,
  verdict: EgressVerdict,
): SyncAction {
  if (!verdict.ok)
    return { kind: 'blocked', key: draft.key, title: '(withheld)', rules: verdict.rules };
  if (found === undefined) return { kind: 'create', key: draft.key, title: draft.title, draft };
  const linked = { key: draft.key, title: draft.title, issue: found.number, url: found.url };
  if (found.state === 'closed') return { kind: 'closed', ...linked };
  return normalize(found.body) === normalize(draft.body)
    ? { kind: 'unchanged', ...linked }
    : { kind: 'update', draft, ...linked };
}

/** What a sync would do. Closed issues are never reopened; stale open issues are reported, not closed. */
export function planIssueSync(
  drafts: ReadonlyArray<ProjectIssueDraft>,
  existing: ReadonlyArray<ExistingIssue>,
): SyncAction[] {
  const byKey = indexByKey(existing);
  const actions = drafts.map((d) => actionFor(d, byKey.get(d.key), guardEgress([d.title, d.body])));
  const current = new Set(drafts.map((d) => d.key));
  const stale = [...byKey.entries()]
    .filter(([key, issue]) => !current.has(key) && issue.state === 'open')
    .map(([key, issue]): SyncAction => ({
      kind: 'stale',
      key,
      title: `issue #${issue.number}`,
      issue: issue.number,
      url: issue.url,
    }));
  return [
    ...actions,
    ...stale.sort((a, b) => (a.kind === 'stale' && b.kind === 'stale' ? a.issue - b.issue : 0)),
  ];
}
