// tools/ci-agent/test/issues.test.ts
//
// Offline tests for the two issue flows: review findings become issues (planning and rendering), and
// autofix picks any reported issue in priority order (eligibility, ranking, attempt accounting).

import { assert, assertEqual, type Registrar } from './harness.js';
import {
  REPAIR_ATTEMPT_CAP,
  attemptMarker,
  countAttempts,
  eligibility,
  fixBranchFor,
  hasOpenFixPr,
  neutraliseClosingKeywords,
  priorityRank,
  rankIssues,
  repairCommitMessage,
  repairPrBody,
} from '../src/issues/repair.js';
import {
  findingKey,
  keyFromFindingBody,
  planFindingIssues,
  renderFindingIssue,
} from '../src/issues/findings.js';
import type { RepoIssue } from '../src/github.js';
import { listOpenPullRequestHeads, setTransport, tokenIsUser } from '../src/github.js';
import { withEnv } from './harness.js';
import { findingKey as keyOf, openFindingIssues } from '../src/issues/findings.js';
import { fileFromFindingBody } from '../src/issues/findings.js';
import type { ReviewResult } from '../src/schemas.js';

type Finding = ReviewResult['findings'][number];

const issue = (overrides: Partial<RepoIssue>): RepoIssue => ({
  number: 1,
  title: 'A reported bug',
  body: 'Steps to reproduce.',
  state: 'open',
  labels: [],
  html_url: 'https://example.invalid/issues/1',
  created_at: '2026-12-01T00:00:00Z',
  ...overrides,
});

const finding = (overrides: Partial<Finding>): Finding => ({
  kind: 'must-fix',
  severity: 'high',
  file: 'packages/core/src/a.ts',
  line: 10,
  title: 'Unchecked result',
  detail: 'The result of parse() is used without a check.',
  ...overrides,
});

export function register(t: Registrar): void {
  // ---- autofix: which issue to pick -------------------------------------------------------

  t('repair: priority labels order issues, then severity labels, then unlabelled last', () => {
    assertEqual(priorityRank(['priority:p0']), 0, 'p0');
    assertEqual(priorityRank(['bug', 'priority:p2']), 2, 'p2 among other labels');
    assertEqual(priorityRank(['severity:high']), 1, 'severity mapped when no priority');
    assertEqual(priorityRank(['priority:p1', 'severity:low']), 1, 'priority wins over severity');
    assertEqual(priorityRank([]), 4, 'unlabelled ranks last');
  });

  t('repair: ranking is priority, then oldest first, then number', () => {
    const ranked = rankIssues([
      issue({ number: 9, labels: [], created_at: '2026-01-01T00:00:00Z' }),
      issue({ number: 5, labels: ['priority:p1'], created_at: '2026-03-01T00:00:00Z' }),
      issue({ number: 3, labels: ['priority:p1'], created_at: '2026-02-01T00:00:00Z' }),
      issue({ number: 7, labels: ['priority:p0'], created_at: '2026-04-01T00:00:00Z' }),
    ]);
    assertEqual(
      ranked.map((i) => i.number),
      [7, 3, 5, 9],
      'p0, then older p1, then newer p1, then unlabelled',
    );
  });

  t('repair: a maintainer-free issue is eligible; the kit will not touch an excluded one', () => {
    assertEqual(
      eligibility(issue({ labels: [] }), { attempts: 0, openFixPr: false }).ok,
      true,
      'reported by anyone',
    );
    for (const label of ['wontfix', 'duplicate', 'invalid', 'question', 'blocked', 'no-auto-fix']) {
      assertEqual(
        eligibility(issue({ labels: [label] }), { attempts: 0, openFixPr: false }).ok,
        false,
        label,
      );
    }
  });

  t('repair: an issue stops after the attempt cap, or while its fix PR is open', () => {
    assertEqual(REPAIR_ATTEMPT_CAP, 2, 'cap is two');
    assertEqual(eligibility(issue({}), { attempts: 2, openFixPr: false }).ok, false, 'cap reached');
    assertEqual(
      eligibility(issue({}), { attempts: 1, openFixPr: true }).ok,
      false,
      'fix PR already open',
    );
    assertEqual(
      eligibility(issue({}), { attempts: 1, openFixPr: false }).ok,
      true,
      'one attempt used, none open',
    );
  });

  t("repair: attempts are counted from this kit's markers only, for this issue only", () => {
    const comments = [
      { body: attemptMarker(4, 1, 'no-patch'), fromBot: true },
      { body: 'Please look at this too.', fromBot: true },
      { body: attemptMarker(4, 2, 'pr'), fromBot: true },
      { body: attemptMarker(40, 1, 'pr'), fromBot: true },
    ];
    assertEqual(countAttempts(4, comments), 2, 'two attempts on issue 4');
    assertEqual(countAttempts(40, comments), 1, 'issue 40 counted separately');
    assertEqual(countAttempts(5, comments), 0, 'no attempts yet');
  });

  t('repair: a marker typed by a person does not count toward the cap', () => {
    const forged = { body: attemptMarker(8, 999, 'error'), fromBot: false };
    assertEqual(countAttempts(8, [forged]), 0, 'a human-typed marker is ignored');
    assertEqual(
      countAttempts(8, [forged, { body: attemptMarker(8, 1, 'started'), fromBot: true }]),
      1,
      'the bot attempt still counts',
    );
  });

  t('repair: a started attempt counts even if the run dies before its outcome', () => {
    assertEqual(
      countAttempts(8, [{ body: attemptMarker(8, 1, 'started'), fromBot: true }]),
      1,
      'started counts as an attempt',
    );
  });

  t('repair: an issue with conflicting priority labels ranks by the more urgent one', () => {
    assertEqual(priorityRank(['priority:p3', 'priority:p0']), 0, 'p0 wins whatever the order');
    assertEqual(priorityRank(['priority:p0', 'priority:p3']), 0, 'p0 wins in either order');
    assertEqual(
      priorityRank(['severity:low', 'severity:high']),
      1,
      'the more severe label wins when no priority is set',
    );
  });

  t('repair: fix branches are unique per run, and an open one is detected per issue', () => {
    assertEqual(fixBranchFor(12, 2, 'r9'), 'ai-autofix/issue-12-attempt-2-r9', 'branch name');
    assert(
      fixBranchFor(12, 2, 'r9') !== fixBranchFor(12, 2, 'r10'),
      'different runs, different branches',
    );
    assert(hasOpenFixPr(12, ['ai-autofix/issue-12-attempt-1']), 'open branch found');
    assert(!hasOpenFixPr(1, ['ai-autofix/issue-12-attempt-1']), 'issue 1 does not match issue 12');
    assert(!hasOpenFixPr(12, ['feature/x']), 'unrelated branch ignored');
  });

  // ---- review: which findings become issues -----------------------------------------------

  t('findings: the key is stable across case and spacing, and differs per file', () => {
    assertEqual(
      findingKey('a.ts', 'Unchecked result'),
      findingKey('a.ts', '  unchecked   RESULT '),
      'normalised title',
    );
    assert(findingKey('a.ts', 'x') !== findingKey('b.ts', 'x'), 'per file');
    assert(/^[0-9a-f]{16}$/.test(findingKey('a.ts', 'x')), '16 hex characters');
  });

  t('findings: only must-fix findings become issues, most severe first, capped', () => {
    const findings = [
      finding({ kind: 'advice', severity: 'critical', title: 'design' }),
      finding({ kind: 'must-fix', severity: 'medium', title: 'medium one' }),
      finding({ kind: 'must-fix', severity: 'critical', title: 'critical one' }),
      finding({ kind: 'must-fix', severity: 'high', title: 'high one' }),
      finding({ kind: 'must-fix', severity: 'low', title: 'low one' }),
    ];
    const plan = planFindingIssues(findings, [], 2);
    assertEqual(
      plan.create.map((c) => c.finding.title),
      ['critical one', 'high one'],
      'top two must-fix',
    );
    assertEqual(plan.skipped, 2, 'the rest are counted, not dropped silently');
  });

  t(
    'findings: a finding whose key already has an issue (open or closed) is not filed again',
    () => {
      const f = finding({ title: 'Unchecked result' });
      const existing = [{ key: findingKey(f.file, f.title), file: f.file, title: f.title }];
      assertEqual(planFindingIssues([f], existing, 3).create.length, 0, 'no duplicate');
    },
  );

  t('findings: a reworded title for the same file, with the same words, is not filed again', () => {
    const f = finding({ title: 'Unchecked result of parse()' });
    const existing = [
      { key: 'ffffffffffffffff', file: f.file, title: 'Unchecked result from parse' },
    ];
    assertEqual(planFindingIssues([f], existing, 3).create.length, 0, 'near-duplicate skipped');
    const elsewhere = [
      {
        key: 'ffffffffffffffff',
        file: 'packages/core/src/other.ts',
        title: 'Unchecked result from parse',
      },
    ];
    assertEqual(
      planFindingIssues([f], elsewhere, 3).create.length,
      1,
      'same words in another file is a new finding',
    );
  });

  t('findings: the marker records the file, and the file is read back from the body', () => {
    const f = finding({ file: 'packages/core/src/has space.ts' });
    const rendered = renderFindingIssue({
      finding: f,
      prNumber: 1,
      prTitle: 't',
      headSha: 'abcdef1',
      kind: 'correctness',
    });
    assertEqual(
      fileFromFindingBody(rendered.body),
      'packages/core/src/has space.ts',
      'file round-trips',
    );
  });

  t('findings: the rendered issue carries the key, a priority and the PR it came from', () => {
    const f = finding({ severity: 'critical' });
    const rendered = renderFindingIssue({
      finding: f,
      prNumber: 42,
      prTitle: 'feat: x',
      headSha: 'abc1234',
      kind: 'correctness',
    });
    assertEqual(
      keyFromFindingBody(rendered.body),
      findingKey(f.file, f.title),
      'marker round-trips',
    );
    assert(rendered.labels.includes('ai-review-finding'), 'finding label');
    assert(rendered.labels.includes('priority:p0'), 'critical maps to p0');
    assert(rendered.body.includes('#42'), 'links the PR');
    assert(rendered.body.includes(`packages/core/src/a.ts`), 'names the file');
    assert(!rendered.labels.includes('auto-fix'), 'the review never applies auto-fix');
  });

  t(
    'findings io: files only the new must-fix findings, reading existing keys from GitHub first',
    async () => {
      const existing = findingKey('packages/core/src/a.ts', 'Existing finding');
      const created: Array<{ title: string; labels: string[]; body: string }> = [];
      const transport = async (url: string, init: RequestInit): Promise<Response> => {
        const method = init.method ?? 'GET';
        if (method === 'GET' && url.includes('/issues?')) {
          return new Response(
            JSON.stringify([
              {
                number: 3,
                title: 'old',
                body: `x\n<!-- ci-agent-finding key=${existing} -->`,
                state: 'closed',
                labels: [],
                html_url: 'u',
                created_at: '2026-01-01T00:00:00Z',
              },
            ]),
            { status: 200 },
          );
        }
        if (method === 'POST' && url.endsWith('/labels'))
          return new Response('{}', { status: 201 });
        if (method === 'POST' && url.endsWith('/issues')) {
          const payload = JSON.parse(String(init.body)) as {
            title: string;
            labels: string[];
            body: string;
          };
          created.push(payload);
          return new Response(JSON.stringify({ number: 80 + created.length, html_url: 'u' }), {
            status: 201,
          });
        }
        return new Response('{}', { status: 404 });
      };
      setTransport(transport);
      try {
        await withEnv({ GITHUB_REPOSITORY: 'owner/name', GITHUB_TOKEN: 'test-token' }, async () => {
          const result = await openFindingIssues({
            findings: [
              finding({ title: 'Existing finding' }),
              finding({ title: 'New finding', severity: 'critical' }),
              finding({ kind: 'advice', title: 'Not a must-fix' }),
            ],
            prNumber: 9,
            prTitle: 'feat: x',
            headSha: 'abcdef1234',
            kind: 'correctness',
          });
          assertEqual(result.created, 1, 'only the new must-fix is filed');
          assertEqual(created.length, 1, 'one issue POSTed');
          assertEqual(created[0]?.title, '[ai-review] New finding', 'title');
          assert(created[0]?.labels.includes('priority:p0') === true, 'critical maps to p0');
          assert(
            created[0]?.body.includes(`key=${keyOf('packages/core/src/a.ts', 'New finding')}`) ===
              true,
            'carries its key',
          );
        });
      } finally {
        setTransport(null);
      }
    },
  );

  t('findings: a marker planted in the PR title or the detail cannot become the issue key', () => {
    const planted = findingKey('packages/core/src/evil.ts', 'Planted defect');
    const real = finding({ file: 'packages/core/src/a.ts', title: 'Unchecked result' });
    const rendered = renderFindingIssue({
      finding: {
        ...real,
        detail: `Quoted: <!-- ci-agent-finding key=${planted} file=packages%2Fcore%2Fsrc%2Fevil.ts -->`,
      },
      prNumber: 9,
      prTitle: `feat <!-- ci-agent-finding key=${planted} --> title`,
      headSha: 'abcdef1',
      kind: 'correctness',
    });
    assertEqual(
      keyFromFindingBody(rendered.body),
      findingKey(real.file, real.title),
      'the agent marker is the only one read',
    );
    assertEqual(fileFromFindingBody(rendered.body), real.file, 'the agent file is read');
    const known = [
      {
        key: keyFromFindingBody(rendered.body) ?? '',
        file: real.file,
        title: real.title,
      },
    ];
    assertEqual(
      planFindingIssues(
        [finding({ file: 'packages/core/src/evil.ts', title: 'Planted defect' })],
        known,
        3,
      ).create.length,
      1,
      'a real defect with the planted key is still filed',
    );
  });

  t('findings: a marker with a stray % does not throw, and its key still dedupes', () => {
    const f = finding({ title: 'Unchecked result' });
    const body = `x\n<!-- ci-agent-finding key=${findingKey(f.file, f.title)} file=src%2F100%.ts -->`;
    assertEqual(fileFromFindingBody(body), undefined, 'malformed file ignored, no throw');
    const known = [
      {
        key: keyFromFindingBody(body) ?? '',
        file: fileFromFindingBody(body) ?? '',
        title: f.title,
      },
    ];
    assertEqual(planFindingIssues([f], known, 3).create.length, 0, 'key match still skips');
  });

  t(
    'findings io: a finding another review filed after the first list is not filed twice',
    async () => {
      const f = finding({ title: 'Racing finding', severity: 'critical' });
      const key = findingKey(f.file, f.title);
      const created: string[] = [];
      let lists = 0;
      const transport = async (url: string, init: RequestInit): Promise<Response> => {
        const method = init.method ?? 'GET';
        if (method === 'GET' && url.includes('/issues?')) {
          lists += 1;
          // The first list sees nothing; the other review files the issue before our create.
          const rows =
            lists === 1
              ? []
              : [
                  {
                    number: 7,
                    title: '[ai-review] Racing finding',
                    body: `<!-- ci-agent-finding key=${key} file=${encodeURIComponent(f.file)} -->`,
                    state: 'open',
                    labels: [],
                    html_url: 'u',
                    created_at: '2026-12-01T00:00:00Z',
                  },
                ];
          return new Response(JSON.stringify(rows), { status: 200 });
        }
        if (method === 'POST' && url.endsWith('/labels'))
          return new Response('{}', { status: 201 });
        if (method === 'POST' && url.endsWith('/issues')) {
          created.push(String(init.body));
          return new Response(JSON.stringify({ number: 8, html_url: 'u' }), { status: 201 });
        }
        return new Response('{}', { status: 404 });
      };
      setTransport(transport);
      try {
        await withEnv({ GITHUB_REPOSITORY: 'owner/name', GITHUB_TOKEN: 'test-token' }, async () => {
          const result = await openFindingIssues({
            findings: [f],
            prNumber: 9,
            prTitle: 'feat: x',
            headSha: 'abcdef1234',
            kind: 'correctness',
          });
          assertEqual(lists, 2, 'listed again right before the create');
          assertEqual(created.length, 0, 'no duplicate issue POSTed');
          assertEqual(
            { created: result.created, skipped: result.skipped },
            { created: 0, skipped: 1 },
            'counted as skipped',
          );
          assertEqual(
            result.duplicates.length,
            1,
            'the near-duplicate is reported, not dropped silently',
          );
        });
      } finally {
        setTransport(null);
      }
    },
  );

  t('repair: a closing keyword in model text cannot close an unrelated issue on merge', () => {
    assert(
      !/fixes\s*:?\s*#\d/i.test(neutraliseClosingKeywords('Fixes #12 in the parser')),
      'Fixes #12 neutralised',
    );
    assert(
      !/closes\s*:?\s*#\d/i.test(neutraliseClosingKeywords('this closes: #99')),
      'closes neutralised',
    );
    assertEqual(
      neutraliseClosingKeywords('See #12 for context'),
      'See #12 for context',
      'a plain reference is untouched',
    );
    assert(
      neutraliseClosingKeywords('Resolved #3').includes('Re\u200bsolved #3'),
      'the keyword is broken and the reference stays readable',
    );
  });

  t('repair: a keyword glued to letters is broken when a reference follows it', () => {
    assert(
      neutraliseClosingKeywords('xfixes #12').includes('xfi​xes #12'),
      'xfixes #12 is broken, as the policy in repair.ts says',
    );
  });

  t('repair: the commit and PR text put our closing keyword after model text, and break model keywords', () => {
    const commit = repairCommitMessage({
      issueNumber: 5,
      title: 'fix: handle null',
      body: 'See #12 for the cause.',
      footer: 'footer line',
    });
    assertEqual(commit.split('\n')[0], 'fix: handle null', 'the subject is the model title, unchanged');
    assert(commit.indexOf('Fixes #5') > commit.indexOf('See #12'), 'our keyword follows the model body');

    const pr = repairPrBody({
      issueNumber: 5,
      body: 'Closes the parser gap.',
      edits: [{ path: 'packages/a/src/a.ts', explanation: 'Fixes #12 in the parser' }],
      rejected: [{ path: 'packages/a/src/b.ts', reason: 'closes #9 is not allowed' }],
      footer: 'footer line',
    });
    assert(!pr.includes('Fixes #12'), 'an edit explanation cannot close #12');
    assert(pr.includes('Fi​xes #12 in the parser'), 'the explanation is broken and still readable');
    assert(!pr.includes('closes #9'), 'a rejection reason cannot close #9');
    const ours = pr.indexOf('Fixes #5');
    assert(ours > pr.indexOf('Closes the parser gap'), 'our keyword follows the model body');
    assert(ours < pr.indexOf('### Applied edits'), 'and precedes the applied edits');
  });

  t(
    'github: open repair heads come from this repository only, so a fork cannot block a repair',
    async () => {
      setTransport(
        async () =>
          new Response(
            JSON.stringify([
              { head: { ref: 'ai-autofix/issue-7-x', repo: { full_name: 'acme/widget' } } },
              { head: { ref: 'ai-autofix/issue-7-y', repo: { full_name: 'mallory/widget' } } },
              { head: { ref: 'feat/z', repo: null } },
            ]),
            { status: 200 },
          ),
      );
      try {
        await withEnv(
          { GITHUB_REPOSITORY: 'acme/widget', GITHUB_TOKEN: 'test-token' },
          async () => {
            assertEqual(
              await listOpenPullRequestHeads(),
              ['ai-autofix/issue-7-x'],
              'only this repository',
            );
          },
        );
      } finally {
        setTransport(null);
      }
    },
  );

  t(
    'repair: a keyword inside a URL path or a file name is not a keyword, and GH-123 is covered',
    () => {
      const path = 'https://example.invalid/fixes#12';
      assert(
        !/fixes#12/.test(neutraliseClosingKeywords(path)),
        'a keyword glued to a reference is broken too',
      );
      assert(
        neutraliseClosingKeywords('Fixes GH-12').includes('Fi\u200bxes'),
        'the GH- form is broken too',
      );
    },
  );

  t('repair: a keyword after a hyphen or a dot is broken when a reference follows it', () => {
    for (const closing of ['auto-fixes #12', 'x.fixes #12', 'docs. Fixes #12']) {
      assert(
        !/fixes\s+#/i.test(neutraliseClosingKeywords(closing)),
        `${closing}: a spaced reference is broken`,
      );
    }
    for (const closing of ['a.fixes#12', 'v2-fixes#12', 'Fixes github.com/acme/widget/issues/12']) {
      assert(
        !/fixes\s*:?\s*(#|github)/i.test(neutraliseClosingKeywords(closing)),
        `${closing} is broken`,
      );
    }
  });

  t(
    'repair: words that merely look like keywords, with no reference after them, are left as written',
    () => {
      const plain = [
        'fix: handle null',
        'this fixes the parser',
        'see src/fix/x.ts and resolve()',
        'https://example.invalid/closed/page',
      ];
      for (const text of plain) {
        assertEqual(neutraliseClosingKeywords(text), text, text);
      }
    },
  );

  t(
    'github: a rate limit or a denied profile read on /user is an error, never "not a person"',
    async () => {
      for (const body of [
        '{"message":"API rate limit exceeded"}',
        '{"message":"Requires authentication"}',
      ]) {
        setTransport(async () => new Response(body, { status: 403 }));
        try {
          await withEnv(
            { GITHUB_REPOSITORY: 'acme/widget', GITHUB_TOKEN: 'test-token' },
            async () => {
              let threw = false;
              try {
                await tokenIsUser();
              } catch {
                threw = true;
              }
              assertEqual(threw, true, `${body} must not read as an installation token`);
            },
          );
        } finally {
          setTransport(null);
        }
      }
    },
  );

  t('github: a transient failure reading /user is an error, never "not a person"', async () => {
    setTransport(async () => new Response('{"message":"Server Error"}', { status: 500 }));
    try {
      await withEnv({ GITHUB_REPOSITORY: 'acme/widget', GITHUB_TOKEN: 'test-token' }, async () => {
        let threw = false;
        try {
          await tokenIsUser();
        } catch {
          threw = true;
        }
        assertEqual(threw, true, 'a 500 must not read as an installation token');
      });
    } finally {
      setTransport(null);
    }
  });

  t('repair: a closing keyword before a cross-repository reference is neutralised too', () => {
    const out = neutraliseClosingKeywords('Fixes acme/other#12 and closes #7');
    assert(!/fixes\s*:?\s*acme\/other#12/i.test(out), 'cross-repository Fixes neutralised');
    assert(!/closes\s*:?\s*#7/i.test(out), 'same-repository closes neutralised');
    assert(out.includes('acme/other#12'), 'the reference stays readable');
  });

  t(
    'repair: a closing keyword before an issue URL, or a list of references, is neutralised too',
    () => {
      const url = neutraliseClosingKeywords('Fixes https://github.com/acme/widget/issues/12');
      assert(!/fixes\s+https?:/i.test(url), 'Fixes before a URL no longer reads as a keyword');
      const list = neutraliseClosingKeywords('Fixes #12, #13 and closes #14');
      assert(!/fixes\s+#/i.test(list), 'Fixes before the first reference is broken');
      assert(!/closes\s+#/i.test(list), 'closes is broken too, so every item in the list is inert');
      assert(list.includes('#13'), 'the list stays readable');
    },
  );

  t(
    'github: a personal token is detected, an installation token that cannot read /user is not',
    async () => {
      setTransport(async () => new Response(JSON.stringify({ type: 'User' }), { status: 200 }));
      try {
        await withEnv(
          { GITHUB_REPOSITORY: 'acme/widget', GITHUB_TOKEN: 'test-token' },
          async () => {
            assertEqual(await tokenIsUser(), true, 'a person');
          },
        );
      } finally {
        setTransport(null);
      }
      setTransport(
        async () =>
          new Response('{"message":"Resource not accessible by integration"}', { status: 403 }),
      );
      try {
        await withEnv(
          { GITHUB_REPOSITORY: 'acme/widget', GITHUB_TOKEN: 'test-token' },
          async () => {
            assertEqual(await tokenIsUser(), false, 'an installation token');
          },
        );
      } finally {
        setTransport(null);
      }
    },
  );
}
