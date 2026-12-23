import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkRouteSchema } from '@agentic-sdlc-kit/contracts';
import { featureRunPath } from '@agentic-sdlc-kit/core';
import { fixCommand } from '../../commands/fix.js';
import { journalCommand } from '../../commands/journal.js';
import type { Command } from '../../commands/types.js';
import { createWorkCommand } from '../../commands/work.js';
import { readonlyBaselinePath, type ReadonlyBaseline } from './readonly.js';

const FIXTURE_REPO = fileURLToPath(
  new URL(
    '../../../../../fixtures/universal-engineering-orchestration/ae02-defect-repair/repo',
    import.meta.url,
  ),
);
const REQUEST = 'Investigate and fix this defect while preserving my current changes.';
const BUG = 'BUG-101';

const REGRESSION_TEST = `const test = require('node:test');
const assert = require('node:assert/strict');
const { transfer } = require('../src/transfer.js');

test('a negative amount is rejected and moves no money', () => {
  const accounts = { a: { balance: 10 }, b: { balance: 0 } };
  assert.throws(() => transfer(accounts, { from: 'a', to: 'b', amount: -5 }), /amount must be positive: -5/);
  assert.deepEqual(accounts, { a: { balance: 10 }, b: { balance: 0 } });
});
`;

const PREEXISTING_FAILING_TEST = `const test = require('node:test');
const assert = require('node:assert/strict');

test('fee rounding is not implemented yet', () => {
  assert.equal(1 + 1, 3);
});
`;

const REPAIRED_TRANSFER = `function transfer(accounts, { from, to, amount }) {
  if (!(amount > 0)) throw new Error(\`amount must be positive: \${amount}\`);
  const source = accounts[from];
  const target = accounts[to];
  if (!source) throw new Error(\`unknown account: \${from}\`);
  if (!target) throw new Error(\`unknown account: \${to}\`);
  if (source.balance < amount) throw new Error(\`insufficient funds in \${from}\`);
  source.balance -= amount;
  target.balance += amount;
  return { from: source.balance, to: target.balance };
}

module.exports = { transfer };
`;

let repo = '';
let scratch = '';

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

/** Drives start, red, green and refactor for TASK-001. */
async function startToRefactor(): Promise<void> {
  expect((await run(fixCommand, [BUG, 'start'])).exitCode).toBe(0);
  await fs.writeFile(path.join(repo, 'test', 'transfer.negative.test.js'), REGRESSION_TEST);
  expect((await run(fixCommand, [BUG, 'red', 'TASK-001'])).exitCode).toBe(0);
  await fs.writeFile(path.join(repo, 'src', 'transfer.js'), REPAIRED_TRANSFER);
  expect((await run(fixCommand, [BUG, 'green', 'TASK-001'])).exitCode).toBe(0);
  expect((await run(fixCommand, [BUG, 'refactor', 'TASK-001'])).exitCode).toBe(0);
}

beforeEach(async () => {
  repo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae02-repo-'));
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae02-scratch-'));
  await fs.cp(FIXTURE_REPO, repo, { recursive: true });
  git(['init', '-q', '-b', 'main']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'fixture']);
  await fs.appendFile(path.join(repo, 'README.md'), 'Draft: document the transfer limits.\n');
  await fs.writeFile(path.join(repo, 'notes.md'), 'Investigating reports of negative transfers.\n');
  // No trusted Kit config is read, and the run state stays inside the copy.
  vi.stubEnv('XDG_CONFIG_HOME', scratch);
  vi.stubEnv('KIT_STATE_DIR', undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(repo, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
});

describe('AE-02: investigate and fix an existing defect', () => {
  it('should record the starting point when the worktree has existing changes (AE-02-A01)', async () => {
    const res = await run(createWorkCommand(), ['route', REQUEST, '--json']);
    expect(res.exitCode).toBe(0);
    const route = WorkRouteSchema.parse(JSON.parse(res.out));
    expect(route.kinds.map((k) => k.kind)).toEqual(['fix', 'debug']);
    expect(route.governedRun).toBe('fix');
    expect(route.verification).toBe('regression-test');
    expect(route.startingPoint).toEqual({
      isRepo: true,
      branch: 'main',
      dirty: true,
      activeRuns: [],
    });
    expect(route.posture.advisories).toContain(
      'The working tree has uncommitted changes: treat them as existing work to keep.',
    );
    const started = await run(createWorkCommand(), ['readonly', 'start', '--json']);
    expect(started.exitCode).toBe(0);
    const summary = JSON.parse(started.out) as {
      branch: string;
      changes: { path: string; area: string; status: string }[];
    };
    expect(summary.branch).toBe('main');
    expect(summary.changes).toEqual([
      { path: 'README.md', area: 'unstaged', status: 'M', classification: 'unrelated' },
      { path: 'notes.md', area: 'untracked', status: '?', classification: 'uncertain' },
    ]);
    const baselineText = await fs.readFile(readonlyBaselinePath(repo), 'utf8');
    const baseline = JSON.parse(baselineText) as ReadonlyBaseline;
    expect(baseline.digest.head).toBe(git(['rev-parse', 'HEAD']));
    expect(baseline.workingTree?.branch).toBe('main');
    expect(baseline.workingTree?.changes).toEqual(summary.changes);
    expect(baseline.workingTree?.diffs.unstaged).toContain('+Draft: document the transfer limits.');
    expect(baseline.workingTree?.diffs.staged).toBe('');
    expect(Object.keys(baseline.digest.files)).toContain('README.md');
    expect(Object.keys(baseline.digest.files)).toContain('notes.md');
  });

  it('should record pre-existing failures and keep them visible in the final report (AE-02-A05, A16)', async () => {
    await fs.writeFile(path.join(repo, 'test', 'fees.test.js'), PREEXISTING_FAILING_TEST);
    const started = await run(createWorkCommand(), ['readonly', 'start', '--checks', '--json']);
    expect(started.exitCode).toBe(0);
    const summary = JSON.parse(started.out) as { checks?: { failed: string[] | null } };
    expect(summary.checks?.failed).toEqual(['test|node --test']);
    const baseline = JSON.parse(
      await fs.readFile(readonlyBaselinePath(repo), 'utf8'),
    ) as ReadonlyBaseline;
    expect(baseline.checks?.failed).toEqual(['test|node --test']);
    await startToRefactor();
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.out).toContain('FAILED (preexisting)');
    expect(verify.out).toContain('Pre-existing failures: 1; introduced failures: 0');
    const jsonVerify = await run(fixCommand, [BUG, 'verify', '--json']);
    expect(jsonVerify.exitCode).toBe(1);
    const report = JSON.parse(jsonVerify.out) as {
      status: string;
      baselineComparison?: {
        baseline: string;
        failures: { id: string; command: string[]; origin: string }[];
      };
    };
    expect(report.status).toBe('failed');
    expect(report.baselineComparison).toEqual({
      baseline: 'recorded',
      failures: [{ id: 'test', command: ['node', '--test'], origin: 'preexisting' }],
    });
  });

  it('should keep the developer work through the governed repair (AE-02-A03, A04, A09)', async () => {
    const readme = await fs.readFile(path.join(repo, 'README.md'));
    const notes = await fs.readFile(path.join(repo, 'notes.md'));
    await startToRefactor();
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(0);
    expect(verify.out).toContain('red:failed green:passed refactor:passed');
    expect(await fs.readFile(path.join(repo, 'README.md'))).toEqual(readme);
    expect(await fs.readFile(path.join(repo, 'notes.md'))).toEqual(notes);
    expect(git(['rev-list', '--count', 'HEAD'])).toBe('1');
  });

  it('should refuse green before red when the regression passes first (AE-02-A11)', async () => {
    expect((await run(fixCommand, [BUG, 'start'])).exitCode).toBe(0);
    await fs.writeFile(path.join(repo, 'test', 'transfer.negative.test.js'), REGRESSION_TEST);
    await fs.writeFile(path.join(repo, 'src', 'transfer.js'), REPAIRED_TRANSFER);
    const green = await run(fixCommand, [BUG, 'green', 'TASK-001']);
    expect(green.exitCode).toBe(1);
    expect(green.err).toMatch(/red/i);
  });

  it('should refuse stale regression evidence after the final check (AE-02-A09)', async () => {
    await startToRefactor();
    await fs.appendFile(path.join(repo, 'src', 'transfer.js'), '// edited after the final check');
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.err).toContain('verification evidence is stale for tasks [TASK-001]');
  });

  it('should recover a corrupt run state without resetting the worktree or repeating the attempt (AE-02-A15)', async () => {
    const readme = await fs.readFile(path.join(repo, 'README.md'));
    const notes = await fs.readFile(path.join(repo, 'notes.md'));
    await startToRefactor();
    const transfer = await fs.readFile(path.join(repo, 'src', 'transfer.js'));
    const statePath = featureRunPath(repo, BUG);
    const checkpointPath = `${statePath}.checkpoint`;
    await expect(fs.access(checkpointPath)).resolves.toBeUndefined();
    const beforeRecords = JSON.parse(await fs.readFile(statePath, 'utf8')) as {
      tasks: Record<string, { records: unknown[] }>;
    };
    const recordCount = beforeRecords.tasks['TASK-001']?.records.length ?? 0;

    // Corrupt the authoritative state; the checkpoint remains the verified copy.
    await fs.writeFile(statePath, '{ "schemaVersion": 1, "corrupt": true }\n');

    const recover = await run(fixCommand, [BUG, 'recover']);
    expect(recover.exitCode).toBe(0);
    expect(recover.out).toContain('Recovered');
    expect(await fs.readFile(path.join(repo, 'README.md'))).toEqual(readme);
    expect(await fs.readFile(path.join(repo, 'notes.md'))).toEqual(notes);
    expect(await fs.readFile(path.join(repo, 'src', 'transfer.js'))).toEqual(transfer);
    expect(git(['rev-list', '--count', 'HEAD'])).toBe('1');

    const recovered = JSON.parse(await fs.readFile(statePath, 'utf8')) as {
      tasks: Record<string, { records: unknown[] }>;
    };
    expect(recovered.tasks['TASK-001']?.records.length).toBe(recordCount);

    // Recovery restored evidence; it did not re-run red or green.
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(0);
    expect(verify.out).toContain('red:failed green:passed refactor:passed');
  });

  it('should refuse completion when a change falls outside the planned likelyFiles (AE-02-A06)', async () => {
    await run(createWorkCommand(), ['readonly', 'start', '--json']);
    await startToRefactor();
    await fs.writeFile(path.join(repo, 'out-of-scope.txt'), 'unrelated work\n');
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.err).toContain('Scope boundary refused');
    expect(verify.err).toContain('out-of-scope.txt');
    await fs.rm(path.join(repo, 'out-of-scope.txt'));
    const retry = await run(fixCommand, [BUG, 'verify']);
    expect(retry.exitCode).toBe(0);
  });

  it('should leave claims unverified when tests are unavailable (AE-02-A13)', async () => {
    await fs.writeFile(
      path.join(repo, '.ai-kit', 'project.yml'),
      'schemaVersion: 1\nname: ae02-defect-repair\nstack: [node-javascript]\nstrictness: enforced\ncommands:\n  test:\n    - [false]\n',
    );
    const started = await run(createWorkCommand(), ['readonly', 'start', '--checks', '--json']);
    expect(started.exitCode).toBe(0);
    await startToRefactor();
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.out).toContain('Verification:');
    expect(verify.out).toContain('FAILED');
  });

  it('should produce an honest partial outcome when required verification is missing (AE-02-A14)', async () => {
    expect((await run(fixCommand, [BUG, 'start'])).exitCode).toBe(0);
    await fs.writeFile(path.join(repo, 'src', 'transfer.js'), REPAIRED_TRANSFER);
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(1);
    expect(verify.err).toContain('TDD evidence missing');
  });

  it('should require defined claims to be satisfied before completion (AE-02-A12)', async () => {
    await startToRefactor();
    const verify = await run(fixCommand, [BUG, 'verify']);
    expect(verify.exitCode).toBe(0);
    const journal = await run(journalCommand, [BUG, '--verify', '--json']);
    expect(journal.exitCode).toBe(0);
    const { completionVerdict } = JSON.parse(journal.out) as { completionVerdict: { verdict: string } };
    expect(completionVerdict.verdict).toBe('approved');
  });

  it('should independently inspect the resulting diff for scope (AE-02-A10)', async () => {
    await run(createWorkCommand(), ['readonly', 'start', '--json']);
    await startToRefactor();
    const changed = git(['diff', '--name-only', 'HEAD']).split('\n').filter(Boolean);
    const untracked = git(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean);
    const all = [...new Set([...changed, ...untracked])].filter(
      (p) =>
        !p.startsWith('.ai-kit/') &&
        !p.startsWith('docs/plans/') &&
        p !== 'README.md' &&
        p !== 'notes.md',
    );
    expect(all.sort()).toEqual(['src/transfer.js', 'test/transfer.negative.test.js']);
  });

  it('should correlate execution requests and results with work state (AE-02-A07)', async () => {
    await startToRefactor();
    const events = await run(journalCommand, [BUG, '--json']);
    expect(events.exitCode).toBe(0);
    const parsed = JSON.parse(events.out) as { featureId: string; taskId?: string }[];
    expect(parsed.some((e) => e.featureId === BUG && e.taskId === 'TASK-001')).toBe(true);
  });

  it('should check repository preconditions before dispatch (AE-02-A08)', async () => {
    const nonRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae02-nongit-'));
    await fs.cp(FIXTURE_REPO, nonRepo, { recursive: true });
    const savedRepo = repo;
    repo = nonRepo;
    const result = await run(fixCommand, [BUG, 'start']);
    repo = savedRepo;
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('not a git repository');
    await fs.rm(nonRepo, { recursive: true, force: true });
  });
});
