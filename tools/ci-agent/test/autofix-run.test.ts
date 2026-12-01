// tools/ci-agent/test/autofix-run.test.ts
//
// Offline end-to-end tests of the automatic-fix runner against a fake GitHub. They prove the contract that matters:
// a push is one commit parented on the reviewed head, moves the branch without force, uses the App token only for
// the writes, and never happens after a human approval, a moved head, or without the App token.

import { assert, assertEqual, type Registrar } from './harness.js';
import { setAuthOverride, setTransport } from '../src/github.js';
import { runAutoFix, type AutoFixRequest } from '../src/autofix/run.js';
import { DEFAULT_ALLOW_PATHS } from '../src/autofix/policy.js';
import type { ReviewResult } from '../src/schemas.js';

const REPO = 'acme/widget';
const HEAD = 'h'.repeat(40);
const PATH = 'packages/core/src/a.ts';
const ORIGINAL = 'const a = 1;\nconst b = 2;\n';
const CONFIG = JSON.stringify({
  singleQuote: true,
  semi: true,
  trailingComma: 'all',
  printWidth: 100,
  tabWidth: 2,
});

type Call = { method: string; path: string; search: string; auth: string | null; body: unknown };

interface FakeOptions {
  readonly approvedByHuman?: boolean;
  /** Approved from the second read of the reviews on, so the approval lands after the gate has passed. */
  readonly approvedAfterFirstRead?: boolean;
  /** The state of that approval. GitHub moves a dismissed review to DISMISSED. */
  readonly approvalState?: string;
  readonly currentHead?: string;
  readonly original?: string;
  readonly headRepo?: string;
}

function fakeGitHub(options: FakeOptions = {}): {
  transport: (url: string, init: RequestInit) => Promise<Response>;
  calls: Call[];
} {
  const calls: Call[] = [];
  let reviewReads = 0;
  const json = (status: number, body: unknown): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const transport = async (url: string, init: RequestInit): Promise<Response> => {
    const u = new URL(url);
    const method = init.method ?? 'GET';
    const auth = (init.headers as Record<string, string> | undefined)?.Authorization ?? null;
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    calls.push({ method, path: u.pathname, search: u.search, auth, body });
    const p = u.pathname;
    const repo = `/repos/${REPO}`;
    if (method === 'GET' && p === repo) return json(200, { default_branch: 'main' });
    if (method === 'GET' && p === `${repo}/pulls/7`) {
      return json(200, {
        number: 7,
        title: 'feat: x',
        body: '',
        state: 'open',
        draft: false,
        head: {
          ref: 'feat/x',
          sha: options.currentHead ?? HEAD,
          repo: { full_name: options.headRepo ?? REPO },
        },
        base: { ref: 'main' },
        labels: [],
        additions: 2,
        deletions: 0,
      });
    }
    if (method === 'GET' && p === `${repo}/pulls/7/reviews`) {
      reviewReads += 1;
      const approved =
        options.approvedByHuman === true ||
        (options.approvedAfterFirstRead === true && reviewReads > 1);
      const state = options.approvalState ?? 'APPROVED';
      return json(200, approved ? [{ state, user: { type: 'User' } }] : []);
    }
    if (method === 'GET' && p === `${repo}/pulls/7/commits`)
      return json(200, [{ commit: { message: 'feat: x' } }]);
    if (method === 'GET' && /^\/repos\/acme\/widget\/git\/commits\/[0-9a-z]+$/.test(p)) {
      return json(200, { sha: p.split('/').pop(), tree: { sha: 'T0' }, message: 'feat: x' });
    }
    if (method === 'GET' && p === `${repo}/git/trees/T0`)
      return json(200, { tree: [{ path: PATH, mode: '100644' }] });
    if (method === 'GET' && p === `${repo}/contents/.prettierrc.json`) {
      return json(200, { encoding: 'base64', content: Buffer.from(CONFIG).toString('base64') });
    }
    if (method === 'GET' && p === `${repo}/contents/.prettierignore`)
      return json(404, { message: 'Not Found' });
    if (method === 'GET' && p === `${repo}/contents/${PATH}`) {
      const content = options.original ?? ORIGINAL;
      return json(200, { encoding: 'base64', content: Buffer.from(content).toString('base64') });
    }
    if (method === 'POST' && p === `${repo}/git/blobs`) return json(201, { sha: 'B1' });
    if (method === 'POST' && p === `${repo}/git/trees`) return json(201, { sha: 'T1' });
    if (method === 'POST' && p === `${repo}/git/commits`) return json(201, { sha: 'C1' });
    if (method === 'PATCH' && p === `${repo}/git/refs/heads/feat/x`)
      return json(200, { ref: 'refs/heads/feat/x' });
    if (method === 'POST' && p === `${repo}/issues/7/comments`) return json(201, { id: 1 });
    return json(500, { message: `unexpected ${method} ${p}` });
  };
  return { transport, calls };
}

const FINDING: ReviewResult['findings'][number] = {
  kind: 'suggestion',
  severity: 'low',
  file: PATH,
  line: 1,
  title: 'Clearer name',
  detail: 'The constant is clearer as a two.',
  replacement: 'const a = 2;',
  current: 'const a = 1;',
};

const REQUEST = (over: Partial<AutoFixRequest> = {}): AutoFixRequest => ({
  prNumber: 7,
  repo: REPO,
  reviewedSha: HEAD,
  diff: `diff --git a/${PATH} b/${PATH}\n--- a/${PATH}\n+++ b/${PATH}\n@@ -1,2 +1,2 @@\n-const a = 1;\n+const a = 1;\n const b = 2;\n`,
  findings: [FINDING],
  appToken: 'app-token',
  ...over,
});

const SETTINGS = { enabled: true, maxCommits: 2, allowPaths: DEFAULT_ALLOW_PATHS };

async function withFake<T>(
  fake: ReturnType<typeof fakeGitHub>,
  body: () => Promise<T>,
): Promise<T> {
  setTransport(fake.transport);
  // CI_AGENT_TOKEN wins over GITHUB_TOKEN in authToken(), so it is cleared too: the suite must not depend on the
  // environment it runs in.
  const saved = {
    repo: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN,
    agent: process.env.CI_AGENT_TOKEN,
  };
  process.env.GITHUB_REPOSITORY = REPO;
  process.env.GITHUB_TOKEN = 'read-token';
  delete process.env.CI_AGENT_TOKEN;
  try {
    return await body();
  } finally {
    setTransport(null);
    setAuthOverride(null);
    process.env.GITHUB_REPOSITORY = saved.repo;
    process.env.GITHUB_TOKEN = saved.token;
    if (saved.agent !== undefined) process.env.CI_AGENT_TOKEN = saved.agent;
  }
}

export function register(t: Registrar): void {
  t(
    'autofix run: a low-risk suggestion is pushed as one commit on the reviewed head, through the App token only',
    async () => {
      const fake = fakeGitHub();
      const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
      assertEqual(outcome.pushed, true, 'pushed');
      assertEqual(outcome.commitSha, 'C1', 'the new commit');
      const commit = fake.calls.find((c) => c.method === 'POST' && c.path.endsWith('/git/commits'));
      assert(commit !== undefined, 'a commit was created');
      const body = commit!.body as { parents: string[]; message: string };
      assertEqual(body.parents, [HEAD], 'parented on the reviewed head');
      assert(
        body.message.includes(`ci-agent-autofix: head=${HEAD}`),
        'the marker is in the message',
      );
      const ref = fake.calls.find((c) => c.method === 'PATCH');
      assertEqual(ref?.body, { sha: 'C1', force: false }, 'a non-forced move of the branch');
      const writes = fake.calls.filter((c) => c.method !== 'GET');
      assert(
        writes.length > 0 && writes.every((c) => c.auth === 'Bearer app-token'),
        'every write used the App token',
      );
      const reads = fake.calls.filter((c) => c.method === 'GET');
      assert(
        reads.every((c) => c.auth === 'Bearer read-token'),
        'every read used the default token',
      );
    },
  );

  t('autofix run: a fork head is refused before any commit is read', async () => {
    const fake = fakeGitHub({ headRepo: 'mallory/widget' });
    const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
    assertEqual(outcome.pushed, false, 'not pushed');
    assert(
      outcome.reasons.some((r) => r.includes('is from mallory/widget')),
      'the reason names the fork',
    );
    assert(!fake.calls.some((c) => c.path.includes('/git/commits/')), 'no commit was read');
    assertEqual(fake.calls.filter((c) => c.method !== 'GET').length, 0, 'no write at all');
  });

  t('autofix run: a dismissed approval does not block, because nothing is left to dismiss', async () => {
    const fake = fakeGitHub({ approvedByHuman: true, approvalState: 'DISMISSED' });
    const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
    assertEqual(outcome.pushed, true, 'pushed');
    assert(
      !outcome.reasons.some((r) => r.includes('approved')),
      'no approval reason is reported',
    );
  });

  t('autofix run: a human approval stops the push before any write', async () => {
    const fake = fakeGitHub({ approvedByHuman: true });
    const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
    assertEqual(outcome.pushed, false, 'not pushed');
    assert(
      outcome.reasons.some((r) => r.includes('approved')),
      'the reason names the approval',
    );
    assertEqual(fake.calls.filter((c) => c.method !== 'GET').length, 0, 'no write at all');
  });

  t('autofix run: a head that moved since the review stops the push before any write', async () => {
    const fake = fakeGitHub({ currentHead: 'z'.repeat(40) });
    const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
    assertEqual(outcome.pushed, false, 'not pushed');
    assert(
      outcome.reasons.some((r) => r.includes('moved')),
      'the reason names the moved head',
    );
    assertEqual(fake.calls.filter((c) => c.method !== 'GET').length, 0, 'no write at all');
  });

  t('autofix run: without the App token nothing is read or written at all', async () => {
    const fake = fakeGitHub();
    const outcome = await withFake(fake, () => runAutoFix(REQUEST({ appToken: null }), SETTINGS));
    assertEqual(outcome.pushed, false, 'not pushed');
    assert(
      outcome.reasons.some((r) => r.includes('App token')),
      'the reason names the token',
    );
    assertEqual(fake.calls.length, 0, 'no request made');
  });

  t('autofix run: when automatic fixes are disabled nothing is read or written', async () => {
    const fake = fakeGitHub();
    const outcome = await withFake(fake, () =>
      runAutoFix(REQUEST(), { ...SETTINGS, enabled: false }),
    );
    assertEqual(outcome.pushed, false, 'not pushed');
    assertEqual(fake.calls.length, 0, 'no request made');
  });

  t('autofix run: an approval given while the fixes are prepared stops the ref move', async () => {
    const fake = fakeGitHub({ approvedAfterFirstRead: true });
    const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
    assertEqual(outcome.pushed, false, 'not pushed');
    assert(
      outcome.reasons.some((r) => r.includes('approved')),
      'the reason names the approval',
    );
    assertEqual(
      fake.calls.filter((c) => c.method === 'PATCH').length,
      0,
      'the branch did not move',
    );
  });

  t('autofix run: a suggestion on a file this pull request does not change is never fetched', async () => {
    const OTHER = 'packages/core/src/other.ts';
    const fake = fakeGitHub();
    const outcome = await withFake(fake, () =>
      runAutoFix(REQUEST({ findings: [{ ...FINDING, file: OTHER }] }), SETTINGS),
    );
    assert(
      outcome.reasons.some((r) => r.includes(`${OTHER} is not in this pull request's diff`)),
      'the reason names the file',
    );
    assert(!fake.calls.some((c) => c.path.endsWith(OTHER)), 'the file was never requested');
  });

  t('autofix run: the size gate counts bytes, so a multibyte file over the limit is refused', async () => {
    // 70,000 two-byte characters: under 120,000 characters, but 140,000 bytes once written.
    const original = `const a = 1;\n${'é'.repeat(70_000)}\n`;
    const fake = fakeGitHub({ original });
    const outcome = await withFake(fake, () => runAutoFix(REQUEST(), SETTINGS));
    assertEqual(outcome.pushed, false, 'not pushed');
    assert(
      outcome.reasons.some((r) => r.includes('bytes would change')),
      'the reason names the byte count',
    );
    assertEqual(fake.calls.filter((c) => c.method !== 'GET').length, 0, 'no write at all');
  });

  t('autofix run: a suggestion on a line the diff does not show is not applied', async () => {
    const fake = fakeGitHub();
    const outcome = await withFake(fake, () =>
      runAutoFix(REQUEST({ findings: [{ ...FINDING, line: 50 }] }), SETTINGS),
    );
    assert(
      outcome.reasons.some((r) =>
        r.includes(`line 50 of ${PATH} is not a line this pull request's diff shows`),
      ),
      'the reason names the line',
    );
    assertEqual(fake.calls.filter((c) => c.method === 'PATCH').length, 0, 'the branch did not move');
  });

  t('autofix run: a suggestion whose line no longer holds the anchored text is not applied', async () => {
    const fake = fakeGitHub();
    const outcome = await withFake(fake, () =>
      runAutoFix(REQUEST({ findings: [{ ...FINDING, current: 'const z = 9;' }] }), SETTINGS),
    );
    assert(
      outcome.reasons.some((r) => r.includes('no longer holds the text the review anchored to')),
      'the reason names the mismatch',
    );
    assertEqual(fake.calls.filter((c) => c.method === 'PATCH').length, 0, 'the branch did not move');
  });
}
