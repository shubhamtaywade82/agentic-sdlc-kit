// AE-06 acceptance scenario: review a pull request and integrate CI findings
// (section 10.6 of docs/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN.md).
// Each test copies the fixture repository into a new git repository, builds a base and a
// pull-request branch, and runs the kit review commands an agent would run there. The test
// stands in for the agent: it writes the findings and resolves them.

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ReviewReportSchema,
  WorkRouteSchema,
  type ReviewReport,
  type ReviewRunState,
  type WorkRoute,
} from '@agentic-sdlc-kit/contracts';
import { evaluateEvidenceChecks, WORK_RECIPES } from '@agentic-sdlc-kit/core';
import { reviewCommand } from '../../commands/review.js';
import type { Command } from '../../commands/types.js';
import { createWorkCommand } from '../../commands/work.js';

const FIXTURE_REPO = fileURLToPath(
  new URL(
    '../../../../../fixtures/universal-engineering-orchestration/ae06-pr-review/repo/',
    import.meta.url,
  ),
);
const REQUEST = 'Review this pull request. Do not modify it.';
const REVIEW_ID = 'REV-601';

const HEAD_PRICING = `function applyDiscount(amount, rate) {
  return Math.round(amount * (1 - rate) * 100) / 100;
}

module.exports = { applyDiscount };
`;

const HEAD_TEST = `const test = require('node:test');
const assert = require('node:assert/strict');
const { applyDiscount } = require('../src/pricing.js');

test('applies a valid discount', () => {
  assert.equal(applyDiscount(100, 0.1), 90);
});

test('rejects a rate outside 0..1', () => {
  assert.throws(() => applyDiscount(100, 2), /invalid rate/);
});

test('rounds to two decimals', () => {
  assert.equal(applyDiscount(10, 0.15), 8.5);
});
`;

const REPAIRED_PRICING = `function applyDiscount(amount, rate) {
  if (rate < 0 || rate > 1) throw new Error('invalid rate: ' + rate);
  return Math.round(amount * (1 - rate) * 100) / 100;
}

module.exports = { applyDiscount };
`;

const CONFIRMED_FINDING = {
  id: 'F-101',
  severity: 'P1',
  axis: 'standards',
  classification: 'correctness',
  adjudication: 'confirmed',
  disposition: 'open',
  tool: 'agent',
  location: { path: 'src/pricing.js', line: 1, endLine: 5 },
  title: 'Rate validation removed from applyDiscount',
  scenario: 'applyDiscount(100, 2) returns -100 instead of throwing.',
  impact: 'Callers can pass an invalid rate and receive a negative amount.',
  evidence: 'The head version no longer checks the rate range before calculating.',
  evidenceRefs: ['src/pricing.js:1-5', 'test/pricing.test.js:9-11'],
  action: 'Restore the rate range check before the calculation.',
};

const HYPOTHESIS_FINDING = {
  id: 'F-102',
  severity: 'P1',
  axis: 'standards',
  classification: 'correctness',
  adjudication: 'hypothesis',
  disposition: 'open',
  tool: 'agent',
  location: { path: 'src/pricing.js', line: 2 },
  title: 'Rounding may be off by one cent for fractional rates',
  scenario: 'A rate that yields a half-cent may round differently than the caller expects.',
  impact: 'Unverified; needs a test with a half-cent amount.',
  evidence: 'Inspection of the rounding expression only; not reproduced.',
  evidenceRefs: ['src/pricing.js:2'],
  action: 'Add a half-cent test before deciding whether to change rounding.',
};

let repo = '';
let scratch = '';
let headSha = '';
let baseSha = '';

function git(args: readonly string[]): string {
  const identity = ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t'];
  return execFileSync('git', ['-C', repo, ...identity, '-c', 'commit.gpgsign=false', ...args], {
    encoding: 'utf8',
  }).trim();
}

/** Runs a kit command in the scenario repository and returns its exit code and output. */
async function run(command: Command, argv: readonly string[]) {
  let out = '';
  let err = '';
  const result = await command.run({
    argv,
    cwd: repo,
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { exitCode: result.exitCode, out, err };
}

async function writeFindings(findings: readonly unknown[]): Promise<string> {
  const dir = path.join(repo, '.ai-kit', 'state');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'findings.json');
  await fs.writeFile(file, JSON.stringify(findings));
  return file;
}

async function startReview(runId = REVIEW_ID): Promise<ReviewRunState> {
  const res = await run(reviewCommand, [
    runId,
    'start',
    '--base',
    'main',
    '--head',
    'HEAD',
    '--json',
  ]);
  expect(res.exitCode).toBe(0);
  return JSON.parse(res.out) as ReviewRunState;
}

async function collect(runId = REVIEW_ID): Promise<ReviewRunState> {
  const res = await run(reviewCommand, [runId, 'collect', '--scanners', 'none', '--json']);
  expect(res.exitCode).toBe(0);
  return (JSON.parse(res.out) as { state: ReviewRunState }).state;
}

async function analyze(runId: string, findings: readonly unknown[]) {
  const file = await writeFindings(findings);
  return run(reviewCommand, [
    runId,
    'analyze',
    '--findings',
    file,
    '--standards',
    'Standards reviewed.',
    '--spec-assessment',
    'No spec provided.',
    '--json',
  ]);
}

async function readReport(runId: string): Promise<{ report: ReviewReport; markdown: string }> {
  const dir = path.join(repo, '.ai-kit', 'reports', 'reviews');
  const report = ReviewReportSchema.parse(
    JSON.parse(await fs.readFile(path.join(dir, `${runId}.json`), 'utf8')),
  );
  const markdown = await fs.readFile(path.join(dir, `${runId}.md`), 'utf8');
  return { report, markdown };
}

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae06-repo-'));
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae06-scratch-'));
  await fs.cp(FIXTURE_REPO, repo, { recursive: true });
  git(['init', '-q', '-b', 'main']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'base']);
  baseSha = git(['rev-parse', 'HEAD']);
  git(['checkout', '-q', '-b', 'pr-601']);
  await fs.writeFile(path.join(repo, 'src', 'pricing.js'), HEAD_PRICING);
  await fs.writeFile(path.join(repo, 'test', 'pricing.test.js'), HEAD_TEST);
  git(['add', 'src/pricing.js', 'test/pricing.test.js']);
  git(['commit', '-q', '-m', 'remove rate validation']);
  headSha = git(['rev-parse', 'HEAD']);
  delete process.env['KIT_HOST'];
  vi.stubEnv('XDG_CONFIG_HOME', scratch);
  vi.stubEnv('KIT_STATE_DIR', undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
});

describe('AE-06: review a pull request and integrate CI findings', () => {
  it('routes the review request and pins the reviewed range (A01)', async () => {
    const routed = await run(createWorkCommand(), ['route', REQUEST, '--json']);
    expect(routed.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(routed.out));
    expect(route.kinds[0]?.kind).toBe('review');
    expect(route.maturity).toBe('exploratory');
    expect(route.verification).toBe('evidence-citations');
    expect(route.governedRun).toBeNull();
    expect(route.posture.ceiling).toBe('R0');
    expect(route.recipe).toContain('Read the change and the issue or spec it claims to address.');
    expect(route.capabilities).toContainEqual(
      expect.objectContaining({ id: 'ecosystem/ci-agent', available: false }),
    );

    const reviewed = await run(createWorkCommand(), ['review', REQUEST, '--json']);
    expect(reviewed.exitCode).toBe(0);
    const parsed = JSON.parse(reviewed.out) as { route: WorkRoute; recorded: { files: number } };
    expect(parsed.route.kinds[0]?.kind).toBe('review');
    expect(parsed.recorded.files).toBeGreaterThan(0);

    const state = await startReview();
    expect(state.baseRef).toBe('main');
    expect(state.headRef).toBe('HEAD');
    expect(state.revision).toBe(headSha);
    expect(state.files).toEqual(['src/pricing.js', 'test/pricing.test.js']);
    expect(git(['diff', '--name-only', `${baseSha}...HEAD`])).toBe(
      'src/pricing.js\ntest/pricing.test.js',
    );
  });

  it('binds findings to the reviewed revision and refuses stale evidence (A02, A03, A06)', async () => {
    await startReview();
    await collect();
    const analyzed = await analyze(REVIEW_ID, [CONFIRMED_FINDING, HYPOTHESIS_FINDING]);
    expect(analyzed.exitCode).toBe(0);
    expect(JSON.parse(analyzed.out).stage).toBe('resolve');

    const blocked = await run(reviewCommand, [REVIEW_ID, 'verify', '--json']);
    expect(blocked.exitCode).toBe(1);
    expect(blocked.err).toContain('blocked by 1 open confirmed blocking finding');

    const waived = await run(reviewCommand, [
      REVIEW_ID,
      'resolve',
      'F-101',
      '--waive',
      '--reason',
      'Temporary waiver for the scenario.',
      '--json',
    ]);
    expect(waived.exitCode).toBe(0);
    const verified = await run(reviewCommand, [REVIEW_ID, 'verify', '--json']);
    expect(verified.exitCode).toBe(0);

    const { report, markdown } = await readReport(REVIEW_ID);
    expect(report.revision).toBe(headSha);
    expect(report.baseRef).toBe('main');
    expect(report.headRef).toBe('HEAD');
    expect(report.scope).toEqual(['src/pricing.js', 'test/pricing.test.js']);
    expect(report.findings).toHaveLength(2);
    expect(report.findings[0]?.disposition).toBe('waived');
    expect(report.findings[1]?.adjudication).toBe('hypothesis');
    expect(report.summary).toMatchObject({ waived: 1, hypotheses: 1, blockingOpen: 0 });
    expect(markdown).toContain(`revision \`${headSha}\``);
    expect(markdown).toContain('## Remaining uncertainty');

    await fs.appendFile(path.join(repo, 'src', 'pricing.js'), '// edited after the review\n');
    const contentChanged = await run(reviewCommand, [REVIEW_ID, 'verify', '--json']);
    expect(contentChanged.exitCode).toBe(1);
    expect(contentChanged.err).toContain('CONTENT_CHANGED');

    git(['add', 'src/pricing.js']);
    git(['commit', '-q', '-m', 'change after the review']);
    const revisionChanged = await run(reviewCommand, [REVIEW_ID, 'verify', '--json']);
    expect(revisionChanged.exitCode).toBe(1);
    expect(revisionChanged.err).toContain('REVISION_MISMATCH');
  });

  it('reviews with no findings without asserting defect absence (A07)', async () => {
    await startReview();
    await collect();
    const analyzed = await analyze(REVIEW_ID, []);
    expect(analyzed.exitCode).toBe(0);
    const verified = await run(reviewCommand, [REVIEW_ID, 'verify', '--json']);
    expect(verified.exitCode).toBe(0);

    const { report, markdown } = await readReport(REVIEW_ID);
    expect(report.scope).toEqual(['src/pricing.js', 'test/pricing.test.js']);
    expect(report.findings).toEqual([]);
    expect(report.summary).toMatchObject({ confirmedOpen: 0, blockingOpen: 0 });
    expect(markdown).toContain('No findings recorded.');
    expect(markdown).toContain(`revision \`${headSha}\``);
    expect(markdown).not.toMatch(/no defects|defect-free/i);
  });

  it('performs no source or remote mutation (A08)', async () => {
    const beforeStatus = git(['status', '--porcelain']);
    const beforeHead = git(['rev-parse', 'HEAD']);
    const beforeFile = await fs.readFile(path.join(repo, 'src', 'pricing.js'));

    await startReview();
    await collect();
    expect((await analyze(REVIEW_ID, [CONFIRMED_FINDING])).exitCode).toBe(0);
    expect(
      (
        await run(reviewCommand, [
          REVIEW_ID,
          'resolve',
          'F-101',
          '--waive',
          '--reason',
          'Temporary waiver for the scenario.',
          '--json',
        ])
      ).exitCode,
    ).toBe(0);
    expect((await run(reviewCommand, [REVIEW_ID, 'verify', '--json'])).exitCode).toBe(0);

    expect(git(['status', '--porcelain'])).toBe(beforeStatus);
    expect(git(['rev-parse', 'HEAD'])).toBe(beforeHead);
    expect(await fs.readFile(path.join(repo, 'src', 'pricing.js'))).toEqual(beforeFile);
    expect(git(['remote'])).toBe('');
  });

  it('creates a bounded follow-up and requires new verification for a repair (A09, A10)', async () => {
    const fixRoute = await run(createWorkCommand(), [
      'route',
      'Review this pull request and fix confirmed issues.',
      '--json',
    ]);
    expect(fixRoute.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(fixRoute.out));
    expect(route.kinds[0]?.kind).toBe('review');
    expect(route.kinds.map((k) => k.kind)).toContain('fix');
    expect(route.governedRun).toBeNull();
    expect(WORK_RECIPES.fix).toMatchObject({ verification: 'regression-test', governedRun: 'fix' });

    await startReview('REV-602');
    await collect('REV-602');
    expect((await analyze('REV-602', [HYPOTHESIS_FINDING])).exitCode).toBe(0);
    expect((await run(reviewCommand, ['REV-602', 'verify', '--json'])).exitCode).toBe(0);

    await startReview('REV-603');
    await collect('REV-603');
    expect((await analyze('REV-603', [CONFIRMED_FINDING])).exitCode).toBe(0);
    expect(
      (await run(reviewCommand, ['REV-603', 'resolve', 'F-101', '--fixed', '--json'])).exitCode,
    ).toBe(0);
    const pending = await run(reviewCommand, ['REV-603', 'verify', '--json']);
    expect(pending.exitCode).toBe(1);
    expect(pending.err).toContain('FIX_UNVERIFIED');

    await fs.writeFile(path.join(repo, 'src', 'pricing.js'), REPAIRED_PRICING);
    await collect('REV-603');
    expect((await analyze('REV-603', [])).exitCode).toBe(0);
    const verified = await run(reviewCommand, ['REV-603', 'verify', '--json']);
    expect(verified.exitCode).toBe(0);
    const { report } = await readReport('REV-603');
    expect(report.findings[0]?.disposition).toBe('fixed');
    expect(report.summary.fixed).toBe(1);
  });

  it('incorporates current CI evidence and refuses CI from an earlier head (A04, A05)', async () => {
    const stateDir = path.join(repo, '.ai-kit', 'state');
    await fs.mkdir(stateDir, { recursive: true });
    const ciPath = path.join(stateDir, 'ci.json');
    await fs.writeFile(
      ciPath,
      JSON.stringify({
        provider: 'github-actions',
        observedAt: '2026-12-23T00:00:00.000Z',
        checks: [
          { name: 'test', status: 'passed', revision: headSha },
          { name: 'lint', status: 'failed', revision: headSha },
        ],
      }),
    );

    await startReview('REV-604');
    const collected = await run(reviewCommand, [
      'REV-604',
      'collect',
      '--scanners',
      'none',
      '--ci',
      ciPath,
      '--json',
    ]);
    expect(collected.exitCode).toBe(0);
    expect((await analyze('REV-604', [])).exitCode).toBe(0);
    expect((await run(reviewCommand, ['REV-604', 'verify', '--json'])).exitCode).toBe(0);
    const { report, markdown } = await readReport('REV-604');
    expect(report.ciEvidence?.provider).toBe('github-actions');
    expect(report.ciEvidence?.checks).toEqual([
      { name: 'test', status: 'passed', revision: headSha },
      { name: 'lint', status: 'failed', revision: headSha },
    ]);
    expect(markdown).toContain('## CI evidence');
    expect(markdown).toContain('| test | passed |');

    const stalePath = path.join(stateDir, 'ci-stale.json');
    await fs.writeFile(
      stalePath,
      JSON.stringify({
        provider: 'github-actions',
        observedAt: '2026-12-23T00:00:00.000Z',
        checks: [{ name: 'test', status: 'passed', revision: baseSha }],
      }),
    );
    await startReview('REV-605');
    const stale = await run(reviewCommand, [
      'REV-605',
      'collect',
      '--scanners',
      'none',
      '--ci',
      stalePath,
      '--json',
    ]);
    expect(stale.exitCode).toBe(1);
    expect(stale.err).toContain('CI_STALE');
    const status = await run(reviewCommand, ['REV-605', 'status', '--json']);
    expect(status.exitCode).toBe(0);
    expect(JSON.parse(status.out).ciEvidence).toBeUndefined();

    await startReview('REV-606');
    await collect('REV-606');
    expect((await analyze('REV-606', [])).exitCode).toBe(0);
    expect((await run(reviewCommand, ['REV-606', 'verify', '--json'])).exitCode).toBe(0);
    const noCi = await readReport('REV-606');
    expect(noCi.markdown).toContain('No CI evidence recorded.');
  });

  it('treats CI evidence from an earlier head as stale (A05)', () => {
    const now = 1_700_000_000_000;
    const checks = evaluateEvidenceChecks({
      required: ['test'],
      latest: new Map([
        [
          'test',
          {
            check: 'test',
            argv: ['node', '--test'],
            exitCode: 0,
            fingerprint: 'head-before',
            ranAt: now - 1000,
            durationMs: 100,
            source: 'run' as const,
          },
        ],
      ]),
      currentFingerprint: 'head-after',
      nowMs: now,
      maxAgeMs: 60_000,
    });
    expect(checks[0]).toMatchObject({
      check: 'test',
      verdict: 'STALE',
      reason: 'files changed after the run',
    });
  });
});
