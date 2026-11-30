import { describe, expect, it } from 'vitest';
import type { FindingGroup } from '@agentic-sdlc-kit/contracts';
import { issueKey } from './issue-key.js';
import {
  DISCOVERED_LABEL,
  keyFromBody,
  planIssueSync,
  renderProjectIssue,
  type ExistingIssue,
} from './project-issue.js';

const group = (
  rule: string,
  path: string,
  count = 1,
  severity: FindingGroup['severity'] = 'medium',
): FindingGroup => ({
  schemaVersion: 1,
  key: issueKey(rule, path),
  rule,
  severity,
  path,
  count,
  locations: Array.from({ length: count }, (_, i) => ({ line: i + 1, column: 3 })),
});

const existing = (
  n: number,
  draftBody: string,
  state: ExistingIssue['state'] = 'open',
): ExistingIssue => ({
  number: n,
  state,
  body: draftBody,
  url: `https://example.invalid/${n}`,
});

describe('renderProjectIssue', () => {
  it('renders evidence, acceptance criteria and a key marker, with labels and no value', () => {
    const d = renderProjectIssue(group('secret-github-token', 'src/config.ts', 2, 'critical'));
    expect(d.title).toBe('[kit-improve] secret-github-token in src/config.ts');
    expect(d.labels).toEqual([DISCOVERED_LABEL, 'priority:p0', 'type:security']);
    expect(d.body).toContain('| 1 | 3 |');
    expect(d.body).toContain('Rotate the credential');
    expect(d.body).toContain('reports no `secret-github-token` finding in `src/config.ts`');
    expect(keyFromBody(d.body)).toBe(issueKey('secret-github-token', 'src/config.ts'));
  });

  it('maps severity to priority and PII rules to the privacy type', () => {
    expect(renderProjectIssue(group('email', 'a.md', 1, 'medium')).labels).toEqual([
      DISCOVERED_LABEL,
      'priority:p2',
      'type:privacy',
    ]);
    expect(renderProjectIssue(group('pan', 'a.md', 1, 'low')).labels).toContain('priority:p3');
  });

  it('never applies the auto-fix label', () => {
    for (const rule of ['email', 'secret-aws-access-key']) {
      expect(renderProjectIssue(group(rule, 'x.ts')).labels).not.toContain('auto-fix');
    }
  });

  it('lists at most 20 locations and says how many more', () => {
    const body = renderProjectIssue(group('email', 'big.csv', 25)).body;
    expect(body).toContain('| 20 | 3 |');
    expect(body).not.toContain('| 21 | 3 |');
    expect(body).toContain('and 5 more');
  });
});

describe('planIssueSync', () => {
  const a = renderProjectIssue(group('email', 'a.ts'));
  const b = renderProjectIssue(group('pan', 'b.ts'));

  it('creates what is new, and leaves an identical open issue unchanged', () => {
    const plan = planIssueSync([a, b], [existing(1, a.body)]);
    expect(plan.map((p) => [p.kind, p.key])).toEqual([
      ['unchanged', a.key],
      ['create', b.key],
    ]);
  });

  it('updates an open issue whose evidence changed, and never reopens a closed one', () => {
    const moved = renderProjectIssue(group('email', 'a.ts', 3));
    expect(planIssueSync([moved], [existing(1, a.body)])[0]).toMatchObject({
      kind: 'update',
      issue: 1,
    });
    expect(planIssueSync([moved], [existing(2, a.body, 'closed')])[0]).toMatchObject({
      kind: 'closed',
      issue: 2,
    });
  });

  it('prefers an open issue when duplicates already exist', () => {
    const plan = planIssueSync([a], [existing(1, a.body, 'closed'), existing(5, a.body)]);
    expect(plan[0]).toMatchObject({ kind: 'unchanged', issue: 5 });
  });

  it('reports open issues whose finding is gone, without closing them', () => {
    const plan = planIssueSync([a], [existing(1, a.body), existing(9, b.body)]);
    expect(plan.find((p) => p.key === b.key)).toMatchObject({ kind: 'stale', issue: 9 });
  });

  it('ignores issues without a key marker', () => {
    expect(planIssueSync([a], [existing(3, 'a hand-written issue')]).map((p) => p.kind)).toEqual([
      'create',
    ]);
  });

  it('blocks a draft that fails the privacy gate, naming rules only', () => {
    const leaky = renderProjectIssue(group('email', 'people/jane.doe@corp-example-test.dev.txt'));
    const plan = planIssueSync([leaky], [existing(4, leaky.body)]);
    expect(plan[0]).toEqual({
      kind: 'blocked',
      key: leaky.key,
      title: '(withheld)',
      rules: ['email'],
    });
  });
});
