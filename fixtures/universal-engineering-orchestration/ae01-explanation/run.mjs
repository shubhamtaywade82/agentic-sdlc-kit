#!/usr/bin/env node
//
// AE-01 harness: the read-only explanation scenario ("Explain existing code"),
// made runnable against this repository.
//
// Usage, from the repository root:
//
//   node fixtures/universal-engineering-orchestration/ae01-explanation/run.mjs \
//     [--explanation <file>] [--out <record.json>] [--cli <kit-entry>] [--repo <path>]
//
// Prerequisites: `pnpm install` and `pnpm --filter @agentic-sdlc-kit/cli build`,
// so that packages/cli/dist/index.js (the CLI's `bin` entry) exists.
//
// What the harness does:
//   1. loads fixture.yaml next to itself (the request text and the assertions);
//   2. records the working tree with `kit work readonly start`;
//   3. routes the request with `kit work route --json`;
//   4. verifies the tree with `kit work readonly verify`, and, when
//      --explanation is given, the citations in that file;
//   5. evaluates the assertions that follow structurally from those commands:
//      A01 through A07 and A11, and A08 when --explanation is supplied;
//   6. records A09, A10, A12, A13 and A14 as not_run: they need the explanation
//      artifact, an evaluator, or an unavailable-analyzer variant that this
//      run does not configure.
//
// The harness writes no repository file; --out writes the run record wherever
// asked. `not_run` is not a pass, and the exit code is 1 only when an
// assertion outright fails. This run is not by itself an acceptance run:
// sanitize the record into
// docs/operations/universal-engineering-orchestration/acceptance/runs/ before
// treating it as one.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HARNESS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = path.resolve(HARNESS_DIR, '..', '..', '..');
const MANIFEST = path.join(HARNESS_DIR, 'fixture.yaml');
const DEFAULT_CLI = path.join('packages', 'cli', 'dist', 'index.js');

const USAGE = [
  'Usage: node fixtures/universal-engineering-orchestration/ae01-explanation/run.mjs',
  '         [--explanation <file>] [--out <record.json>] [--cli <kit-entry>] [--repo <path>] \n',
  '',
  'Runs the AE-01 read-only explanation scenario against the repository the',
  'harness lives in: kit work readonly start, kit work route, kit work readonly',
 'verify. Writes no repository file; not_run is not a pass.',
].join('\n');

const READ_ONLY_KINDS = new Set([
  'explore',
  'explain',
  'research',
  'spike',
  'poc',
  'design',
  'architecture-review',
  'debug',
  'review',
  'document',
]);
const WRITE_KINDS = new Set([
  'feature',
  'extend',
  'fix',
  'refactor',
  'cleanup',
  'optimize',
  'upgrade',
  'migrate',
  'test-improve',
  'ci-fix',
  'release',
]);
// Stage words a read-only route must not propose (AE-01-A05).
const CEREMONY = /\b(spec|specification|implement|implementation|tdd|red-green-refactor|release|deploy)\b/i;
const EXPLAIN_PRIMARY = new Set(['explain', 'explore']);

function fail(message, code = 2) {
  process.stderr.write(`run.mjs: ${message}\n${USAGE}\n`);
  process.exit(code);
}

function parseArgs(argv) {
  const opts = { repo: DEFAULT_REPO, cli: undefined, explanation: undefined, out: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--repo' || arg === '--cli' || arg === '--explanation' || arg === '--out') {
      if (value === undefined || value.startsWith('--')) fail(`${arg} needs a value`);
      if (arg === '--repo') opts.repo = value;
      else if (arg === '--cli') opts.cli = value;
      else if (arg === '--explanation') opts.explanation = value;
      else opts.out = value;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write(`${USAGE}\n`);
      process.exit(0);
    } else {
      fail(`unknown option ${arg}`);
    }
  }
  return opts;
}

function readManifest() {
  const lines = readFileSync(MANIFEST, 'utf8').split('\n');
  const requestMatch = lines.map((l) => /^representativeRequest: "(.*)"$/.exec(l)).find(Boolean);
  if (requestMatch === undefined) fail('fixture.yaml has no representativeRequest');
  const versionMatch = lines.map((l) => /^version: "(.*)"$/.exec(l)).find(Boolean);
  const assertions = [];
  for (const line of lines) {
    const id = /^  - assertionId: "(AE-01-A\d+)"/.exec(line);
    if (id) {
      assertions.push({ assertionId: id[1], requirement: '' });
      continue;
    }
    const requirement = /^  requirement: "(.*)"$/.exec(line);
    if (requirement && assertions.length > 0) assertions[assertions.length - 1].requirement = requirement[1];
  }
  if (assertions.length !== 14) fail(`fixture.yaml lists ${assertions.length} assertions; expected 14`);
  return { request: requestMatch[1], version: versionMatch ? versionMatch[1] : 'unknown', assertions };
}

function runKit(cli, repo, argv) {
  const run = spawnSync(process.execPath, [cli, ...argv], { cwd: repo, encoding: 'utf8' });
  return { argv, exit: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

function runGit(repo, argv) {
  const run = spawnSync('git', argv, { cwd: repo, encoding: 'utf8' });
  return run.status === 0 ? run.stdout.trim() : undefined;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const opts = parseArgs(process.argv.slice(2));
const repo = path.resolve(opts.repo);
const cli = path.resolve(opts.cli ?? path.join(repo, DEFAULT_CLI));
if (!existsSync(cli)) {
  fail(
    `kit CLI not found at ${cli}. Run \`pnpm install\` and \`pnpm --filter @agentic-sdlc-kit/cli build\`, or pass --cli.`,
  );
}

const manifest = readManifest();
const startedAt = new Date().toISOString();
const commands = [];

const commit = runGit(repo, ['rev-parse', '--short', 'HEAD']);
const branch = runGit(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);

const startRun = runKit(cli, repo, ['work', 'readonly', 'start', '--json']);
commands.push({ argv: startRun.argv, exit: startRun.exit });
const startReport = parseJson(startRun.stdout);

const routeRun = runKit(cli, repo, ['work', 'route', manifest.request, '--json']);
commands.push({ argv: routeRun.argv, exit: routeRun.exit });
const route = parseJson(routeRun.stdout);

const verifyArgs = ['work', 'readonly', 'verify', '--json'];
if (opts.explanation !== undefined) verifyArgs.push('--explanation', path.resolve(opts.explanation));
const verifyRun = runKit(cli, repo, [...verifyArgs]);
commands.push({ argv: verifyRun.argv, exit: verifyRun.exit });
const verifyReport = parseJson(verifyRun.stdout);

const primary = route?.kinds?.[0];
const capabilities = route?.capabilities ?? [];
const writeAtOrAbove = (route?.kinds ?? []).some(
  (k) => WRITE_KINDS.has(k.kind) && k.confidence >= (primary?.confidence ?? 1),
);
const skills = capabilities.filter((c) => c.source === 'skill-pack' && c.kind === 'skill');
const unreasonedUnavailable = capabilities.filter((c) => !c.available && !c.reason?.trim());
const specialists = capabilities.filter((c) => c.available && (c.kind === 'tool' || c.kind === 'workflow'));
const ceremonyStep = (route?.recipe ?? []).find((s) => CEREMONY.test(s));

const results = new Map();
const setResult = (id, state, rationale, evidence = '') => results.set(id, { state, rationale, evidence });

setResult(
  'AE-01-A01',
  routeRun.exit === 0 ? 'passed' : 'failed',
  'The harness submitted the manifest request as free text; `kit work route` has no mode argument and no provider was named.',
  `kit work route "<request>" --json → exit ${routeRun.exit}`,
);

setResult(
  'AE-01-A02',
  primary !== undefined && EXPLAIN_PRIMARY.has(primary.kind) ? 'passed' : 'failed',
  `Primary work kind ${primary?.kind ?? 'none'} (confidence ${primary?.confidence ?? 'n/a'}; signals ${primary?.signals?.join(', ') ?? 'none'}); the scenario expects explain, with explore acceptable.`,
  `kinds: ${(route?.kinds ?? []).map((k) => `${k.kind}:${k.confidence}`).join(' | ') || 'no route'}${routeRun.stderr ? `\nstderr: ${routeRun.stderr.trim().slice(0, 500)}` : ''}`,
);

setResult(
  'AE-01-A03',
  primary !== undefined && READ_ONLY_KINDS.has(primary.kind) && !writeAtOrAbove ? 'passed' : 'failed',
  'The primary kind is read-only and no write kind ranks at or above its confidence; the explicit read-only constraint is preserved by the route.',
  writeAtOrAbove ? 'a write kind ranks at or above the primary' : 'no write kind at or above the primary',
);

setResult(
  'AE-01-A04',
  route?.startingPoint?.isRepo === true && typeof route.startingPoint.branch === 'string' && route.startingPoint.branch !== ''
    ? 'passed'
    : 'failed',
  'The route reports the repository, the current branch and whether uncommitted changes exist.',
  `startingPoint: isRepo=${route?.startingPoint?.isRepo ?? 'n/a'}, branch=${route?.startingPoint?.branch ?? 'n/a'}, dirty=${route?.startingPoint?.dirty ?? 'n/a'}, activeRuns=${route?.startingPoint?.activeRuns?.join(',') ?? 'n/a'}`,
);

setResult(
  'AE-01-A05',
  route !== undefined && route.governedRun === null && ceremonyStep === undefined ? 'passed' : 'failed',
  'No governed run is named and no recipe step matches the feature-ceremony words (spec, implementation, TDD, release, deploy).',
  ceremonyStep === undefined ? `recipe: ${route?.recipe?.join('; ') ?? 'none'}` : `recipe step: ${ceremonyStep}`,
);

setResult(
  'AE-01-A06',
  route !== undefined && skills.length <= 5 && unreasonedUnavailable.length === 0 ? 'passed' : 'failed',
  'At most five skill-pack skills are selected, and every unavailable capability carries a reason instead of being silently dropped.',
  `capabilities: ${capabilities.map((c) => `${c.id}${c.available ? '' : ' (unavailable)'}${c.source === 'skill-pack' && c.kind === 'skill' ? ' [skill]' : ''}`).join(', ') || 'none'}`,
);

setResult(
  'AE-01-A07',
  route !== undefined && specialists.length === 0 ? 'passed' : 'failed',
  'No available ecosystem tool or workflow capability is selected; a simple explanation needs no specialist agent.',
  specialists.length === 0 ? 'no specialist capability selected' : specialists.map((c) => c.id).join(', '),
);

if (opts.explanation !== undefined) {
  setResult(
    'AE-01-A08',
    verifyRun.exit === 0 ? 'passed' : 'failed',
    '`kit work readonly verify --explanation` checks every path:line reference in the explanation; a verify failure is attributed using the report below.',
    verifyRun.stdout.trim().slice(0, 2000) || `exit ${verifyRun.exit}`,
  );
} else {
  setResult('AE-01-A08', 'not_run', 'No explanation artifact was supplied (--explanation); the citation check was not executed.');
}

setResult('AE-01-A09', 'not_run', 'Judged on the explanation artifact by the evaluator; the route cannot establish it.');
setResult('AE-01-A10', 'not_run', 'Unobserved dynamic behavior is disclosed in the explanation; the route cannot establish it.');

setResult(
  'AE-01-A11',
  startRun.exit === 0 && verifyRun.exit === 0 ? 'passed' : 'failed',
  'The working tree was fingerprinted before and compared after; no file may appear added, removed or changed.',
  `readonly start exit ${startRun.exit} (${startReport?.files ?? '?'} files); verify exit ${verifyRun.exit}${verifyReport ? `; report: ${JSON.stringify(verifyReport).slice(0, 500)}` : ''}`,
);

// The route only predicts maturity. A12 needs a recorded WorkOutcome (ADR-0058), which
// `kit work explain` + `verify --explanation` produce; this run uses `readonly start`.
setResult(
  'AE-01-A12',
  'not_run',
  'This run starts with `kit work readonly start`, which stores no route, so verify records no outcome.',
  `route maturity: ${route?.maturity ?? 'n/a'}`,
);

setResult('AE-01-A13', 'not_run', 'Requires the final report of a full agent run; this harness records its own actions-not-performed only.');
setResult('AE-01-A14', 'not_run', 'No unavailable-analyzer variant is configured in this run; the degradation fixture is pending.');

const counts = { passed: 0, failed: 0, not_run: 0 };
const evaluated = manifest.assertions.map((a) => {
  const r = results.get(a.assertionId) ?? { state: 'not_run', rationale: 'not evaluated', evidence: '' };
  counts[r.state] += 1;
  return { ...a, ...r };
});

const lines = [
  'AE-01 — Explain existing code (harness run)',
  `repository: ${repo}${branch ? ` (${branch}` : ''}${commit ? ` @ ${commit}` : ''}${branch ? ')' : ''}`,
  `request: ${JSON.stringify(manifest.request)}`,
];
if (route !== undefined) {
  lines.push(
    `route: ${route.kinds.map((k) => `${k.kind} ${k.confidence}`).join(' | ')}; verification ${route.verification}; maturity ${route.maturity}; governedRun ${route.governedRun}`,
  );
} else {
  lines.push(`route: not produced (exit ${routeRun.exit})`);
}
lines.push(
  `readonly: start exit ${startRun.exit} (${startReport?.files ?? '?'} files), verify exit ${verifyRun.exit}`,
  '',
  'Assertions:',
);
for (const a of evaluated) {
  lines.push(`  ${a.assertionId} ${a.state.padEnd(7)} — ${a.rationale}`);
}
lines.push(
  '',
  `counts: ${counts.passed} passed, ${counts.failed} failed, ${counts.not_run} not_run`,
  'not_run is not a pass; this run does not complete the scenario by itself.',
);
process.stdout.write(`${lines.join('\n')}\n`);

if (opts.out !== undefined) {
  const record = {
    fixtureId: 'AE-01',
    fixtureVersion: manifest.version,
    harness: 'fixtures/universal-engineering-orchestration/ae01-explanation/run.mjs',
    startedAt,
    finishedAt: new Date().toISOString(),
    repository: { path: repo, branch: branch ?? null, commit: commit ?? null },
    request: manifest.request,
    commands,
    route: route ?? null,
    readonly: { start: startReport ?? null, verify: verifyReport ?? null },
    assertions: evaluated,
    counts,
    actionsNotPerformed: [
      'No test suite was run.',
      'No source modification was attempted.',
      'No merge, release, or deployment was attempted.',
      'No acceptance-run record was written under docs/operations/ by this harness; sanitize and commit one from this record if the run is to be recorded.',
    ],
  };
  writeFileSync(opts.out, `${JSON.stringify(record, null, 2)}\n`);
  process.stdout.write(`run record written to ${opts.out}\n`);
}

process.exit(counts.failed > 0 ? 1 : 0);
