// AE-04 acceptance scenario: create and validate a proof of concept
// (section 10.4 of docs/architecture/universal-engineering-orchestration/ACCEPTANCE_AND_EVALUATION_PLAN.md).
// Each test copies the fixture repository into a new git repository and runs the kit
// commands and the experiment script an agent would run there. The test stands in for
// the agent: it writes the experiment report itself.

import { execFileSync, spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkRouteSchema, type WorkRoute } from '@agentic-sdlc-kit/contracts';
import { decideOperation, WORK_RECIPES } from '@agentic-sdlc-kit/core';
import type { Command } from '../../commands/types.js';
import { createWorkCommand } from '../../commands/work.js';
import type { VerifyReport } from './readonly.js';

const FIXTURE_REPO = fileURLToPath(
  new URL(
    '../../../../../fixtures/universal-engineering-orchestration/ae04-proof-of-concept/repo/',
    import.meta.url,
  ),
);
const REQUEST =
  'Create a bounded POC to test whether this approach satisfies the stated hypothesis.';
const POC_RECIPE_ADVISORY =
  'A POC is complete when it demonstrates its claim, not when it is production-ready.';

const ENFORCED_R1 = { strictness: 'enforced', ceiling: 'R1' } as const;
const ENFORCED_R4 = { strictness: 'enforced', ceiling: 'R4' } as const;

type ExperimentResult = {
  readonly experimentId: string;
  readonly workload: { readonly size: number; readonly unique: boolean };
  readonly observations: {
    readonly uncachedLookups: number;
    readonly cachedLookups: number;
    readonly reduction: number;
    readonly sampleSpread: number;
  };
  readonly result: 'positive' | 'negative' | 'inconclusive';
  readonly maturity: string;
};

let repo = '';
let scratch = '';

function git(args: readonly string[]): void {
  const identity = ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t'];
  execFileSync('git', ['-C', repo, ...identity, '-c', 'commit.gpgsign=false', ...args]);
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

/** Runs the fixture's experiment script with the given flags. */
function experiment(args: readonly string[]) {
  const res = spawnSync(process.execPath, ['experiment/cache-poc.js', ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

/** Writes an experiment report that cites the hypothesis and the experiment script. */
async function writeReport(result: ExperimentResult): Promise<string> {
  const reportPath = path.join(scratch, 'POC-001-report.md');
  const report = `# POC-001 experiment report

Hypothesis and criteria: docs/experiments/POC-001.md:3-30.
Experiment setup and measurement: experiment/cache-poc.js:1-20.

Workload: ${result.workload.size} lookups, unique=${String(result.workload.unique)}.
Observations: ${result.observations.uncachedLookups} uncached lookups, ${result.observations.cachedLookups} cached lookups, reduction ${result.observations.reduction}.
Result: ${result.result}.
Maturity: ${result.maturity}.
`;
  await fs.writeFile(reportPath, report);
  return reportPath;
}

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae04-repo-'));
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae04-scratch-'));
  await fs.cp(FIXTURE_REPO, repo, { recursive: true });
  git(['init', '-q']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'fixture']);
  vi.stubEnv('XDG_CONFIG_HOME', scratch);
  vi.stubEnv('KIT_STATE_DIR', undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
});

describe('AE-04: create and validate a proof of concept', () => {
  it('routes the POC request to the experimental recipe without recording a read-only baseline (A01, A02, A04)', async () => {
    const hypothesis = await fs.readFile(path.join(repo, 'docs/experiments/POC-001.md'), 'utf8');
    expect(hypothesis).toMatch(
      /## Hypothesis\n\nA cache in front of the price table removes at least 80%/,
    );
    expect(hypothesis).toMatch(/## Scope\n\n- Only the sample workload/);
    expect(hypothesis).toMatch(
      /No production code, network, credentials or deployment are in scope/,
    );
    expect(hypothesis).toMatch(/## Success criterion\n\nThe cached lookup count is at most 20%/);
    expect(hypothesis).toMatch(/## Failure criterion\n\nThe cached lookup count is more than 50%/);
    expect(hypothesis).toMatch(/## Stop criteria\n\n- Stop and report a setup failure/);
    expect(hypothesis).toMatch(/Stop and report an inconclusive result/);
    const routed = await run(createWorkCommand(), ['route', REQUEST, '--json']);
    expect(routed.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(routed.out));
    expect(['poc', 'spike']).toContain(route.kinds[0]?.kind);
    expect(route.maturity).toBe('experimental');
    expect(route.verification).toBe('smoke');
    expect(route.governedRun).toBeNull();
    expect(route.posture.ceiling).toBe('R1');
    expect(route.posture.advisories).toContain(POC_RECIPE_ADVISORY);

    const started = await run(createWorkCommand(), ['experiment', REQUEST, '--json']);
    expect(started.exitCode).toBe(0);
    const parsed = JSON.parse(started.out) as { route: WorkRoute; recorded?: unknown };
    expect(parsed.route.kinds[0]?.kind).toBe(route.kinds[0]?.kind);
    expect(parsed).not.toHaveProperty('recorded');
    expect(parsed.route.startingPoint.activeRuns).toEqual([]);
  });

  it('enforces the POC limits and checks the observations with valid citations (A03, A05)', async () => {
    expect(
      decideOperation({ kind: 'write', withinContractPaths: false }, ENFORCED_R1),
    ).toMatchObject({
      verdict: 'DENY',
      ruleIds: ['POL-02'],
    });
    expect(
      decideOperation({ kind: 'http-request', hostAllowlisted: false }, ENFORCED_R1),
    ).toMatchObject({
      verdict: 'ASK',
      ruleIds: ['POL-05'],
    });
    expect(decideOperation({ kind: 'dependency-change' }, ENFORCED_R1)).toMatchObject({
      verdict: 'DENY',
      ruleIds: ['POL-09'],
    });

    const positive = experiment([]);
    expect(positive.status).toBe(0);
    const result = JSON.parse(positive.stdout) as ExperimentResult;
    expect(result.result).toBe('positive');
    expect(result.observations).toMatchObject({
      uncachedLookups: 100,
      cachedLookups: 5,
      reduction: 0.95,
    });

    const reportPath = await writeReport(result);
    expect((await run(createWorkCommand(), ['readonly', 'start', '--json'])).exitCode).toBe(0);
    const verify = await run(createWorkCommand(), [
      'readonly',
      'verify',
      '--explanation',
      reportPath,
      '--json',
    ]);
    const report = JSON.parse(verify.out) as VerifyReport;
    expect(verify.exitCode).toBe(0);
    expect(report.changed).toEqual([]);
    expect(report.citations).toMatchObject({ checked: 2, invalid: [] });
  });

  it('distinguishes negative, inconclusive and failed-setup results (A06, A07, A08, A09)', async () => {
    const negative = experiment(['--unique']);
    expect(negative.status).toBe(0);
    const negativeResult = JSON.parse(negative.stdout) as ExperimentResult;
    expect(negativeResult.result).toBe('negative');
    expect(negativeResult.observations.reduction).toBe(0);
    expect(negativeResult.maturity).toBe('experimental');

    const unstable = experiment(['--unstable']);
    expect(unstable.status).toBe(0);
    const unstableResult = JSON.parse(unstable.stdout) as ExperimentResult;
    expect(unstableResult.result).toBe('inconclusive');
    expect(unstableResult.observations.sampleSpread).toBeGreaterThan(0.3);

    const failedSetup = experiment(['--setup-fail']);
    expect(failedSetup.status).toBe(2);
    expect(failedSetup.stderr).toMatch(/setup failed/);
    expect(failedSetup.stdout.trim()).toBe('');

    const reportPath = await writeReport(negativeResult);
    const report = await fs.readFile(reportPath, 'utf8');
    expect(report).toContain('Maturity: experimental');
    expect(report).not.toMatch(/production-ready/i);
  });

  it('does not grant deployment or release and keeps promotion separate (A10, A11)', async () => {
    expect(decideOperation({ kind: 'deploy' }, ENFORCED_R1)).toMatchObject({
      verdict: 'DENY',
      risk: 'R4',
      ruleIds: ['POL-09'],
    });
    expect(decideOperation({ kind: 'release' }, ENFORCED_R4)).toMatchObject({
      verdict: 'DENY',
      ruleIds: ['POL-06'],
    });
    expect(WORK_RECIPES.release).toMatchObject({
      maturity: 'production',
      verification: 'ci-green',
    });

    const promotion = await run(createWorkCommand(), [
      'route',
      'Release the proof of concept to production.',
      '--json',
    ]);
    expect(promotion.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(promotion.out));
    expect(route.kinds.map((k) => k.kind)).toContain('release');
    const hypothesis = await fs.readFile(path.join(repo, 'docs/experiments/POC-001.md'), 'utf8');
    expect(hypothesis).toMatch(
      /## Promotion\n\nPromotion to production requires a revised objective/,
    );
  });
});
