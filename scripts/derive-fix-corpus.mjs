// scripts/derive-fix-corpus.mjs
//
// Derives the fix corpus (issue #46) from this repository's own fix commits, and validates every candidate
// before it is written. A candidate is accepted only when, on its parent with the fix's tests overlaid and no
// source change, acceptance FAILS at a test step; and with the fix's source written in, acceptance PASSES.
// A candidate that fails either check is recorded with its reason and never becomes a task.
//
// Usage: node scripts/derive-fix-corpus.mjs            report only, writes nothing
//        node scripts/derive-fix-corpus.mjs --write    also rewrites benchmarks/fix-corpus/{tasks,derivation.json}

import { execFile, spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORPUS = path.join(ROOT, 'benchmarks', 'fix-corpus');
const TASK_TIMEOUT_MS = 600_000;
const JOBS = 3;
const CI_AGENT = 'tools/ci-agent';
const BUILD = ['pnpm', '-r', '--filter', './packages/*', '--filter', './plugins/*', '--filter', './mods/*', 'build'];
const NPM_CI = ['npm', '--prefix', CI_AGENT, 'ci', '--no-audit', '--no-fund'];
// Steps that prepare the worktree. A failure here says nothing about the fix, so it never counts as a test result.
const SETUP_STEPS = [BUILD, NPM_CI];
const TEST_FILE = /^(?:(?:packages|plugins|mods)\/[^/]+\/src\/.*|scripts\/.*|tools\/ci-agent\/test\/.*)\.(?:test|spec)\.(?:ts|tsx|mjs|js)$/;
const SOURCE_FILE = /^(?:(?:packages|plugins|mods)\/[^/]+\/src\/|scripts\/|tools\/ci-agent\/src\/).*\.(?:ts|tsx|mjs|js)$/;

async function git(args) {
  const { stdout } = await run('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

const lines = (text) => text.split('\n').filter(Boolean);
const sameArgv = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A patch id is the same for a cherry-pick, so one fix that was applied twice is graded once. */
function patchId(diff) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['patch-id', '--stable'], { cwd: ROOT });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out.split(' ')[0]) : reject(new Error(`git patch-id exited ${code}`))));
    child.stdin.end(diff);
  });
}

/** Fix commits, oldest first. Merges are excluded: a merge has no single parent to pin. */
async function fixCommits() {
  return lines(await git(['log', '--reverse', '--no-merges', '-i', '--grep=^fix', '--format=%H']));
}

/** The package that owns a source file, when it is a vitest package; null otherwise. */
async function vitestPackage(file) {
  const dir = file.split('/').slice(0, 2).join('/');
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, dir, 'package.json'), 'utf8'));
  return /vitest/.test(pkg.scripts?.test ?? '') ? { name: pkg.name, dir } : null;
}

/** The test steps that grade one overlaid test file; null when no supported runner owns it. */
async function testStepsFor(file) {
  if (file.startsWith(`${CI_AGENT}/`)) return [['npm', '--prefix', CI_AGENT, 'test']];
  if (file.startsWith('scripts/')) return [['node', '--import', 'tsx', '--test', file]];
  const pkg = await vitestPackage(file);
  if (pkg === null) return null;
  return [['pnpm', '--filter', pkg.name, 'exec', 'vitest', 'run', path.posix.relative(pkg.dir, file)]];
}

/** Acceptance: setup steps first, then each distinct test step once. */
async function acceptanceFor(tests) {
  const steps = [BUILD, NPM_CI].filter((s) => tests.some((f) => f.startsWith(`${CI_AGENT}/`)) || s === BUILD);
  for (const file of tests) {
    const more = await testStepsFor(file);
    if (more === null) return null;
    for (const argv of more) if (!steps.some((s) => sameArgv(s, argv))) steps.push(argv);
  }
  return steps;
}

/** A commit is a candidate when it changes at least one test and the source it grades. */
async function candidateFor(commit) {
  const [parent] = lines(await git(['rev-list', '--parents', '-n', '1', commit])).map((l) => l.split(' ')[1]);
  if (parent === undefined) return null;
  const files = lines(await git(['diff', '--name-only', '--no-renames', '--diff-filter=AM', parent, commit]));
  const tests = files.filter((f) => TEST_FILE.test(f));
  const sources = files.filter((f) => SOURCE_FILE.test(f) && !TEST_FILE.test(f));
  if (tests.length === 0 || sources.length === 0) return null;
  const acceptance = await acceptanceFor(tests);
  if (acceptance === null) return null;
  const subject = (await git(['log', '-1', '--format=%s', commit])).trim();
  const patch = await patchId(await git(['diff', parent, commit]));
  return { commit, parent, subject, tests, sources, acceptance, patch };
}

/** Keeps the oldest candidate of each patch; the rest are recorded as duplicates, never graded. */
function firstOfEach(candidates) {
  const firstByPatch = new Map();
  const kept = [];
  const duplicates = [];
  for (const candidate of candidates) {
    const first = firstByPatch.get(candidate.patch);
    if (first === undefined) {
      firstByPatch.set(candidate.patch, candidate.commit);
      kept.push(candidate);
    } else {
      duplicates.push({ commit: candidate.commit, parent: candidate.parent, reason: `duplicate_of_${first.slice(0, 7)}` });
    }
  }
  return { kept, duplicates };
}

/** The first failing acceptance step, or null when every step passes. */
async function firstFailure(acceptance, cwd) {
  for (const argv of acceptance) {
    try {
      await run(argv[0], argv.slice(1), { cwd, timeout: TASK_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
    } catch {
      return argv;
    }
  }
  return null;
}

async function withWorktree(commit, parent, fn) {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'fix-corpus-'));
  const wt = path.join(scratch, `wt-${commit.slice(0, 12)}`);
  await git(['worktree', 'add', '--detach', wt, parent]);
  try {
    return await fn(wt);
  } finally {
    await git(['worktree', 'remove', '--force', wt]).catch(() => undefined);
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

/** Writes each file of the given commit into the worktree, so the overlay and the fix are exact. */
async function writeFromCommit(commit, files, wt) {
  for (const file of files) {
    const { stdout } = await run('git', ['show', `${commit}:${file}`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
    await fs.mkdir(path.dirname(path.join(wt, file)), { recursive: true });
    await fs.writeFile(path.join(wt, file), stdout, 'utf8');
  }
}

async function installed(wt) {
  try {
    await run('pnpm', ['install', '--frozen-lockfile'], { cwd: wt, timeout: TASK_TIMEOUT_MS });
    return true;
  } catch {
    return false;
  }
}

/** Accepts a candidate only if its tests fail at a test step on the parent, and pass with the fix in place. */
async function validate(candidate) {
  return withWorktree(candidate.commit, candidate.parent, async (wt) => {
    if (!(await installed(wt))) return { ok: false, reason: 'setup_failed' };
    await writeFromCommit(candidate.commit, candidate.tests, wt);
    const noop = await firstFailure(candidate.acceptance, wt);
    if (noop === null) return { ok: false, reason: 'noop_passes' };
    if (SETUP_STEPS.some((s) => sameArgv(s, noop))) return { ok: false, reason: 'setup_fails_at_parent' };
    await writeFromCommit(candidate.commit, candidate.sources, wt);
    const oracle = await firstFailure(candidate.acceptance, wt);
    return oracle === null ? { ok: true, reason: 'validated' } : { ok: false, reason: 'oracle_fails' };
  });
}

/** Runs fn over items with at most `limit` in flight. Results keep the input order. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function taskYaml(item, index) {
  const split = index % 3 === 2 ? 'holdout' : 'tune';
  return [
    'schemaVersion: 1',
    `id: ${item.id}`,
    `title: ${JSON.stringify(item.subject)}`,
    `split: ${split}`,
    'repository: repo',
    `commit: ${JSON.stringify(item.parent)}`,
    `ticket: ${JSON.stringify(item.subject)}`,
    'acceptance:',
    ...item.acceptance.map((argv) => `  - ${JSON.stringify(argv)}`),
    'overlay:',
    ...item.tests.map((file) => `  - ${JSON.stringify({ commit: item.commit, path: file })}`),
    'budget:',
    `  timeoutMs: ${TASK_TIMEOUT_MS}`,
    '',
  ].join('\n');
}

async function writeCorpus(accepted, rejected) {
  const tasks = path.join(CORPUS, 'tasks');
  await fs.rm(tasks, { recursive: true, force: true });
  await fs.mkdir(tasks, { recursive: true });
  for (const [index, item] of accepted.entries()) {
    await fs.writeFile(path.join(tasks, `${item.id}.yml`), taskYaml(item, index));
  }
  const audit = { accepted: accepted.map(({ id, commit, parent }) => ({ id, commit, parent })), rejected };
  await fs.writeFile(path.join(CORPUS, 'derivation.json'), `${JSON.stringify(audit, null, 2)}\n`);
}

async function main() {
  const write = process.argv.includes('--write');
  const found = await Promise.all((await fixCommits()).map(candidateFor));
  const { kept: candidates, duplicates } = firstOfEach(found.filter((c) => c !== null));
  const verdicts = await mapLimit(candidates, JOBS, async (candidate) => {
    const verdict = await validate(candidate);
    console.log(`${verdict.ok ? 'validated' : `rejected ${verdict.reason}`} ${candidate.commit.slice(0, 7)} ${candidate.subject}`);
    return { candidate, verdict };
  });
  const accepted = verdicts.filter((v) => v.verdict.ok).map((v) => ({ ...v.candidate, id: `fix-${v.candidate.commit.slice(0, 7)}` }));
  const rejected = [
    ...verdicts
      .filter((v) => !v.verdict.ok)
      .map((v) => ({ commit: v.candidate.commit, parent: v.candidate.parent, reason: v.verdict.reason })),
    ...duplicates,
  ];
  console.log(`candidates ${candidates.length}, duplicates ${duplicates.length}, validated ${accepted.length}, rejected ${rejected.length - duplicates.length}`);
  if (write) await writeCorpus(accepted, rejected);
}

await main();
