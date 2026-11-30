// tools/ci-agent/test/review-gate.test.ts
//
// Offline tests for the review gate and focused requests. GitHub is faked through setTransport; no
// test calls GitHub or Ollama Cloud.

import { assert, assertEqual, withEnv, type Registrar } from './harness.js';
import { setTransport, type CheckRun, type PullRequest } from '../src/github.js';
import { evaluateReviewGate, parseReviewMarkers, reviewMarker, type GateInput } from '../src/review/gate.js';
import { decideReview, gateConfigFromEnv, reviewTimeoutMsFromEnv, waitForChecks, type GateConfig } from '../src/review/gate-state.js';
import { focusFor, parseReviewRequest } from '../src/review/request.js';

const REPO = 'owner/name';
const SHA = 'a'.repeat(40);
const SELF = 'advisory review (Ollama Cloud)';
const green = (name: string): CheckRun => ({ name, status: 'completed', conclusion: 'success' });

const base: GateInput = {
  kind: 'correctness',
  repo: REPO,
  pr: { state: 'open', draft: false, headSha: SHA, headRepo: REPO, labels: [] },
  checks: [green('verify (node 22 on ubuntu-latest)'), green('GitGuardian Security Checks')],
  selfChecks: [SELF],
  reviewedHeads: [],
  skipLabel: 'no-ai-review',
};

const codes = (input: GateInput): string[] => evaluateReviewGate(input).reasons.map((r) => r.code);

const CONFIG: GateConfig = { repo: REPO, selfChecks: [SELF], skipLabel: 'no-ai-review', waitMs: 60_000, pollMs: 20_000 };

export function register(t: Registrar): void {
  t('request: defaults to correctness and rejects unknown kinds', () => {
    assertEqual(parseReviewRequest(undefined, undefined), { kind: 'correctness' }, 'default kind');
    assert(typeof parseReviewRequest('style', undefined) === 'string', 'unknown kind is an error');
  });

  t('request: custom needs an instruction, and only custom accepts one', () => {
    assert(typeof parseReviewRequest('custom', '') === 'string', 'custom without instruction');
    assert(typeof parseReviewRequest('security', 'look at auth') === 'string', 'instruction on a non-custom kind');
    assert(typeof parseReviewRequest('custom', 'x'.repeat(501)) === 'string', 'instruction over the cap');
    assertEqual(parseReviewRequest('custom', ' keep APIs compatible '), { kind: 'custom', instruction: 'keep APIs compatible' }, 'custom ok');
  });

  t('request: each kind narrows the prompt to one focus', () => {
    assert(focusFor({ kind: 'security' }).includes('Security'), 'security focus');
    assert(!focusFor({ kind: 'security' }).includes('Architecture'), 'security does not ask for architecture');
    assert(focusFor({ kind: 'custom', instruction: 'check retries' }).includes('check retries'), 'custom focus');
  });

  t('gate: an open, non-draft, same-repo PR with all other checks green runs', () => {
    assertEqual(evaluateReviewGate(base), { run: true, reasons: [] }, 'runs');
  });

  t('gate: draft, closed, fork and the skip label each block, and all reasons are reported', () => {
    const blocked = { ...base, pr: { ...base.pr, state: 'closed', draft: true, headRepo: 'someone/fork', labels: ['no-ai-review'] } };
    assertEqual(codes(blocked), ['closed', 'draft', 'fork', 'skip-label'], 'every reason collected');
  });

  t('gate: pending and failing checks block; skipped and neutral do not', () => {
    const pending = { ...base, checks: [...base.checks, { name: 'macos', status: 'in_progress', conclusion: null }] };
    assertEqual(codes(pending), ['checks-pending'], 'pending blocks');
    const failing = { ...base, checks: [...base.checks, { name: 'lint', status: 'completed', conclusion: 'failure' }] };
    assertEqual(codes(failing), ['checks-failing'], 'failure blocks');
    const fine = { ...base, checks: [...base.checks, { name: 'docs', status: 'completed', conclusion: 'skipped' }, { name: 'n', status: 'completed', conclusion: 'neutral' }] };
    assertEqual(codes(fine), [], 'skipped and neutral pass');
  });

  t('gate: a failed earlier AI review does not block the next one (its own check is excluded)', () => {
    const input = { ...base, checks: [...base.checks, { name: SELF, status: 'completed', conclusion: 'failure' }] };
    assertEqual(codes(input), [], 'own failed check ignored');
  });

  t('gate: no other checks yet means CI has not run, so the review waits', () => {
    assertEqual(codes({ ...base, checks: [green(SELF)] }), ['no-checks'], 'no other checks');
  });

  t('gate: the same kind at the same head is never reviewed twice; another kind still runs', () => {
    const reviewed = { ...base, reviewedHeads: [{ kind: 'correctness', sha: SHA }] };
    assertEqual(codes(reviewed), ['already-reviewed'], 'duplicate blocked');
    assertEqual(codes({ ...reviewed, kind: 'security' }), [], 'other kind runs');
  });

  t('gate: the size budget applies only when configured', () => {
    const big = { ...base, pr: { ...base.pr, changedLines: 5000 } };
    assertEqual(codes(big), [], 'no budget, no limit');
    assertEqual(codes({ ...big, maxChangedLines: 3000 }), ['over-budget'], 'budget enforced');
  });

  t('markers: a posted marker round-trips; malformed markers are ignored', () => {
    const body = `review text\n${reviewMarker('testing', SHA)}\n<!-- ci-agent-review kind=x sha=short -->`;
    assertEqual(parseReviewMarkers([body, null]), [{ kind: 'testing', sha: SHA }], 'one valid marker');
  });

  t('config: defaults, overrides, and malformed values that fail instead of defaulting', () => {
    const d = gateConfigFromEnv({}, REPO);
    assert(typeof d !== 'string' && d.waitMs === 300_000 && d.skipLabel === 'no-ai-review', 'defaults');
    assert(typeof gateConfigFromEnv({ REVIEW_WAIT_SECONDS: 'soon' }, REPO) === 'string', 'malformed wait');
    assert(typeof gateConfigFromEnv({ REVIEW_MAX_CHANGED_LINES: '-5' }, REPO) === 'string', 'negative budget');
    const o = gateConfigFromEnv({ REVIEW_SELF_CHECKS: 'a, b', REVIEW_MAX_CHANGED_LINES: '4000' }, REPO);
    assert(typeof o !== 'string' && o.selfChecks.length === 2 && o.maxChangedLines === 4000, 'overrides');
  });

  t('timeout: 300s by default, overridable within 30 to 600 seconds, never silently defaulted', () => {
    assertEqual(reviewTimeoutMsFromEnv({}), 300_000, 'default');
    assertEqual(reviewTimeoutMsFromEnv({ REVIEW_TIMEOUT_SECONDS: '' }), 300_000, 'empty means default');
    assertEqual(reviewTimeoutMsFromEnv({ REVIEW_TIMEOUT_SECONDS: '450' }), 450_000, 'override');
    for (const bad of ['10', '601', '2m', '-1']) {
      assert(typeof reviewTimeoutMsFromEnv({ REVIEW_TIMEOUT_SECONDS: bad }) === 'string', `rejects ${bad}`);
    }
  });

  t('wait: re-reads until the other checks finish, without waiting on its own check', async () => {
    const states: CheckRun[][] = [
      [{ name: 'verify', status: 'in_progress', conclusion: null }, { name: SELF, status: 'in_progress', conclusion: null }],
      [green('verify'), { name: SELF, status: 'in_progress', conclusion: null }],
    ];
    let reads = 0;
    let slept = 0;
    const checks = await waitForChecks(SHA, CONFIG, {
      readChecks: async () => states[Math.min(reads++, states.length - 1)] ?? [],
      sleep: async () => void slept++,
      now: () => 0,
    });
    assertEqual(slept, 1, 'one poll');
    assertEqual(checks[0]?.status, 'completed', 'returns the finished state');
  });

  t('wait: gives up at the deadline and returns the still-pending state', async () => {
    let clock = 0;
    const checks = await waitForChecks(SHA, CONFIG, {
      readChecks: async () => [{ name: 'slow', status: 'queued', conclusion: null }],
      sleep: async (ms) => void (clock += ms),
      now: () => clock,
    });
    assertEqual(checks[0]?.status, 'queued', 'still pending after the budget');
    assert(clock >= CONFIG.waitMs, 'waited the full budget, no longer');
  });

  t('decide: a draft PR is skipped without waiting for checks', async () => {
    const pr = { number: 7, title: 't', state: 'open', draft: true, body: null, base: { ref: 'main' }, head: { ref: 'f', sha: SHA, repo: { full_name: REPO } } } as PullRequest;
    setTransport((async () => new Response('[]', { status: 200 })) as unknown as Parameters<typeof setTransport>[0]);
    try {
      await withEnv({ GITHUB_REPOSITORY: REPO, GITHUB_TOKEN: 't' }, async () => {
        let slept = 0;
        const decision = await decideReview(pr, { kind: 'correctness' }, CONFIG, {
          readChecks: async () => [{ name: 'verify', status: 'in_progress', conclusion: null }],
          sleep: async () => void slept++,
          now: () => 0,
        });
        assertEqual(slept, 0, 'no wait for a disqualified PR');
        assert(!decision.run && decision.reasons.some((r) => r.code === 'draft'), 'draft reported');
      });
    } finally {
      setTransport(null);
    }
  });
}
