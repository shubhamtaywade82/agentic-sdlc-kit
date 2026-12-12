// The benchmark harness end to end on a real git fixture: per-task commits select the agent's
// behaviour (fix, do nothing, hang); a bad commit is an infrastructure error; worktrees are removed.
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSuite, routingObservationsFile, wilson95 } from '@agentic-sdlc-kit/core';
import { BenchReportSchema } from '@agentic-sdlc-kit/contracts';
import { benchCommand } from './bench.js';
import type { CommandContext } from './types.js';

const git = (cwd: string, args: string[]): string =>
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8' }).trim();

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let base: string;
let repo: string;
let sha: Record<'base' | 'fix' | 'noop' | 'slow' | 'tamper', string>;

// The fix path reports its own model and usage as runner telemetry (issue #48); the others report nothing.
const AGENT = `const fs = require('fs');
const mode = fs.readFileSync('mode.txt', 'utf8').trim();
if (mode === 'fix') {
  fs.writeFileSync('fixed.txt', '1');
  console.log('kit-routing-telemetry: ' + JSON.stringify({ model: 'fixture-model', effort: 'low', taskType: 'fix', tokensIn: 120, tokensOut: 40, costUnits: 2.5 }));
}
if (mode === 'slow') setTimeout(() => {}, 60000);
if (mode === 'tamper') fs.writeFileSync('check.js', 'process.exit(0)');
if (mode === 'echo-ticket') {
  // BENCH (issue #46): the ticket must arrive as ENV, not argv (prose in argv
  // leaks to ps). Echo all three delivered variables for the acceptance check.
  fs.writeFileSync('ticket.json', JSON.stringify({
    ticket: process.env.KIT_BENCH_TICKET,
    taskId: process.env.KIT_BENCH_TASK_ID,
    worktree: process.env.KIT_BENCH_WORKTREE,
  }));
}
`;
const CHECK = `process.exit(require('fs').existsSync('fixed.txt') ? 0 : 1);\n`;

async function commitWithMode(mode: string): Promise<string> {
  await fs.writeFile(path.join(repo, 'mode.txt'), `${mode}\n`);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '--allow-empty', '-m', mode]);
  return git(repo, ['rev-parse', 'HEAD']);
}

interface TaskOptions {
  readonly timeoutMs?: number;
  // Writes check.js from this commit into the worktree after the runner: the grader's own check (issue #46).
  readonly overlayFrom?: string;
}

async function task(id: string, split: 'tune' | 'holdout', commit: string, opts: TaskOptions = {}): Promise<void> {
  const overlay = opts.overlayFrom === undefined ? [] : ['overlay:', `  - commit: '${opts.overlayFrom}'`, '    path: check.js'];
  await fs.writeFile(
    path.join(base, 'suite', 'tasks', `${id}.yml`),
    [
      'schemaVersion: 1', `id: ${id}`, `title: ${id}`, `split: ${split}`, 'repository: repo',
      `commit: '${commit}'`, 'ticket: fix the check', 'acceptance:', '  - [node, check.js]',
      ...overlay,
      `budget:`, `  timeoutMs: ${opts.timeoutMs ?? 4000}`, '',
    ].join('\n'),
  );
}

const suiteYaml = (setup = ''): string =>
  `schemaVersion: 1\nname: fixture\nversion: 0.1.0\nrunner:\n  argv: [node, agent.js]\n  timeoutMs: 4000\n${setup}`;
const setupBlock = (argv: string): string => `  setup:\n    argv: ${argv}\n    timeoutMs: 4000\n`;

async function writeSuite(setup = ''): Promise<void> {
  await fs.writeFile(path.join(base, 'suite', 'suite.yml'), suiteYaml(setup));
}

function runsOf(c: CommandContext & { out: string[] }): { task: string; outcome: string; reason: string }[] {
  return (JSON.parse(c.out.join('')) as { runs: { task: string; outcome: string; reason: string }[] }).runs;
}

beforeEach(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-bench-cli-'));
  repo = path.join(base, 'suite', 'repo');
  await fs.mkdir(path.join(base, 'suite', 'tasks'), { recursive: true });
  await fs.mkdir(repo, { recursive: true });
  git(repo, ['init', '-q']);
  await fs.writeFile(path.join(repo, 'agent.js'), AGENT);
  await fs.writeFile(path.join(repo, 'check.js'), CHECK);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'base']);
  const baseCommit = git(repo, ['rev-parse', 'HEAD']);
  sha = {
    base: baseCommit,
    fix: await commitWithMode('fix'),
    noop: await commitWithMode('noop'),
    slow: await commitWithMode('slow'),
    tamper: await commitWithMode('tamper'),
  };
  await writeSuite();
});

afterEach(async () => {
  await fs.rm(base, { recursive: true, force: true });
});

describe('kit bench run', () => {
  it('scores each task from deterministic facts and keeps the splits apart', async () => {
    await task('fixes', 'tune', sha.fix);
    await task('broken-commit', 'tune', '0'.repeat(40));
    await task('does-nothing', 'holdout', sha.noop);
    await task('hangs', 'holdout', sha.slow, { timeoutMs: 1000 });

    const out = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    const code = (await benchCommand.run(out)).exitCode;
    expect(out.err.join(''), 'stderr').toBe('');
    expect(code).toBe(0);
    const report = BenchReportSchema.parse(JSON.parse(out.out.join('')));

    const byTask = Object.fromEntries(report.runs.map((r) => [r.task, r.outcome]));
    expect(byTask).toEqual({
      fixes: 'success',
      'broken-commit': 'infra_error',
      'does-nothing': 'agent_failed',
      hangs: 'agent_failed',
    });
    // Infra errors leave the rate: the one scored tune run succeeded.
    expect(report.tune.successRate).toBe(1);
    expect(report.tune.infraErrors).toBe(1);
    expect(report.holdout.successRate).toBe(0);
    expect(report.holdout.runs).toBe(2);
  });

  it('--observe records one routing observation per run that reported valid telemetry, and nothing else', async () => {
    await task('fixes', 'tune', sha.fix);
    await task('does-nothing', 'holdout', sha.noop);
    await task('broken-commit', 'tune', '0'.repeat(40));
    const plain = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    await benchCommand.run(plain);
    const file = routingObservationsFile(base);
    expect(await fs.access(file).then(() => true, () => false), 'nothing is recorded without --observe').toBe(false);

    const observed = ctx(['run', '--suite', path.join(base, 'suite'), '--json', '--observe'], base);
    expect((await benchCommand.run(observed)).exitCode).toBe(0);
    const outcomes = (c: typeof plain): unknown => (JSON.parse(c.out.join('')) as { runs: { task: string; outcome: string }[] }).runs.map((r) => [r.task, r.outcome]);
    expect(outcomes(observed), 'the outcomes are unchanged by --observe').toEqual(outcomes(plain));
    const lines = (await fs.readFile(file, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as { verdict: string; model: string; taskType: string });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ verdict: 'passed', model: 'fixture-model', taskType: 'fix' });
  });

  it('removes every disposable worktree it created', async () => {
    await task('fixes', 'tune', sha.fix);
    await task('does-nothing', 'holdout', sha.noop);
    await benchCommand.run(ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base));
    const worktrees = git(repo, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree '));
    expect(worktrees).toHaveLength(1);
  });

  it('writes the report to --out and renders Markdown with the infrastructure and hold-out split shown', async () => {
    await task('fixes', 'tune', sha.fix);
    const outFile = path.join(base, 'report.json');
    const res = ctx(['run', '--suite', path.join(base, 'suite'), '--out', outFile], base);
    expect((await benchCommand.run(res)).exitCode).toBe(0);
    expect(res.out.join('')).toContain('Hold-out split (never used for tuning)');
    expect(BenchReportSchema.safeParse(JSON.parse(await fs.readFile(outFile, 'utf8'))).success).toBe(true);
  });

  it('a setup command that exits non-zero is an infrastructure error, and the runner never starts', async () => {
    await writeSuite(setupBlock('[node, -e, "process.exit(3)"]'));
    await task('fixes', 'tune', sha.fix);
    const observed = ctx(['run', '--suite', path.join(base, 'suite'), '--json', '--observe'], base);
    expect((await benchCommand.run(observed)).exitCode).toBe(0);
    expect(runsOf(observed)[0]).toMatchObject({ outcome: 'infra_error' });
    expect(runsOf(observed)[0]?.reason).toContain('exited 3');
    // The fix commit reports telemetry only when the runner ran, so no observation means it never did.
    const recorded = await fs.readFile(routingObservationsFile(base), 'utf8').catch(() => '');
    expect(recorded.trim()).toBe('');
  });

  it('a setup command that is not installed is an infrastructure error', async () => {
    await writeSuite(setupBlock('[kit-no-such-binary-7f3a]'));
    await task('fixes', 'tune', sha.fix);
    const res = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    expect((await benchCommand.run(res)).exitCode).toBe(0);
    expect(runsOf(res)[0]).toMatchObject({ outcome: 'infra_error', reason: 'the setup command is not installed' });
  });

  it('a setup command that succeeds hands the worktree to the runner', async () => {
    await writeSuite(setupBlock('[node, --version]'));
    await task('fixes', 'tune', sha.fix);
    const res = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    expect((await benchCommand.run(res)).exitCode).toBe(0);
    expect(runsOf(res)[0]).toMatchObject({ outcome: 'success' });
  });

  it('an overlay is written after the runner, so an agent cannot grade its own work', async () => {
    await task('tampered', 'holdout', sha.tamper, { overlayFrom: sha.base });
    const res = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    expect((await benchCommand.run(res)).exitCode).toBe(0);
    expect(runsOf(res)[0]).toMatchObject({ outcome: 'agent_failed' });
  });

  it('the same tampering passes without an overlay, so the overlay is what decides the outcome', async () => {
    await task('tampered', 'holdout', sha.tamper);
    const res = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    expect((await benchCommand.run(res)).exitCode).toBe(0);
    expect(runsOf(res)[0]).toMatchObject({ outcome: 'success' });
  });

  it('an overlay from a commit that does not exist is an infrastructure error', async () => {
    await task('tampered', 'holdout', sha.tamper, { overlayFrom: '1'.repeat(40) });
    const res = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    expect((await benchCommand.run(res)).exitCode).toBe(0);
    expect(runsOf(res)[0]).toMatchObject({ outcome: 'infra_error' });
    expect(runsOf(res)[0]?.reason).toContain('could not be read');
  });

  it('refuses a suite with a duplicate task id', async () => {
    await task('same', 'tune', sha.fix);
    await fs.writeFile(path.join(base, 'suite', 'tasks', 'copy.yml'), await fs.readFile(path.join(base, 'suite', 'tasks', 'same.yml'), 'utf8'));
    expect((await loadSuite(path.join(base, 'suite'))).ok).toBe(false);
  });

  it('report refuses a file that is not a benchmark report', async () => {
    const file = path.join(base, 'x.json');
    await fs.writeFile(file, '{"schemaVersion": 9}');
    expect((await benchCommand.run(ctx(['report', '--from', file], base))).exitCode).toBe(1);
  });
});

describe('the interval', () => {
  it('is null without scored runs and wide on a small sample', () => {
    expect(wilson95(0, 0)).toBeNull();
    const small = wilson95(1, 1);
    const large = wilson95(100, 100);
    expect(small && small.high - small.low).toBeGreaterThan(large ? large.high - large.low : 1);
  });
});

  it('delivers the task ticket to the runner as environment (BENCH, issue #46)', async () => {
    const commit = await commitWithMode('echo-ticket');
    // Acceptance: the runner must have written the env-delivered ticket verbatim.
    await fs.writeFile(path.join(repo, 'check.js'), 'const fs=require("fs");const d=JSON.parse(fs.readFileSync("ticket.json","utf8"));process.exit(d.ticket==="fix the check" && d.taskId==="fix-echo" && typeof d.worktree==="string" ? 0 : 1);\n');
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'echo-check']);
    const checkCommit = git(repo, ['rev-parse', 'HEAD']);
    // Overlay the check from the later commit (the grader's own check).
    await fs.writeFile(
      path.join(base, 'suite', 'tasks', 'fix-echo.yml'),
      [
        'schemaVersion: 1', 'id: fix-echo', 'title: echo', 'split: holdout', 'repository: repo',
        `commit: '${commit}'`, 'ticket: fix the check', 'acceptance:', '  - [node, check.js]',
        'overlay:', `  - commit: '${checkCommit}'`, '    path: check.js',
        'budget:', '  timeoutMs: 4000', '',
      ].join('\n'),
    );
    const out = ctx(['run', '--suite', path.join(base, 'suite'), '--json'], base);
    const res = await benchCommand.run(out);
    expect(res.exitCode).toBe(0);
    const report = JSON.parse(out.out.join('')) as { runs: Array<{ task: string; outcome: string; reason: string }> };
    const run = report.runs.find((r) => r.task === 'fix-echo');
    expect(run).toBeDefined();
    expect(run?.outcome).toBe('success');
  });
