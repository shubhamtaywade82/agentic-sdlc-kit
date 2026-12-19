// tooling/host-conformance/opencode/run.mjs
//
// Reusable OpenCode host conformance runner (HOST_CONFORMANCE.md golden-task requirement).
//
// What is real: the OpenCode binary (headless `opencode run`), the kit CLI, the files `kit host install
// opencode` writes, OpenCode's plugin loader and tool execution, and every kit gate. What is NOT real: the
// model. A local replay stub (scripted-model.mjs) emits a fixed sequence of tool calls, so the run is
// deterministic and needs no credentials. A pass therefore shows that the HOST and the KIT behave correctly
// for this trace; it says nothing about how a real model follows the procedure.
//
// Every verdict is read from the kit and the filesystem after the run, never from the model's text.
//
// usage: node tooling/host-conformance/opencode/run.mjs --kit <packages/cli/dist/index.js> [--out <dir>]
//        requires `opencode` on PATH (opencode-ai), node >= 22, npm, git.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i === -1 ? dflt : args[i + 1];
};
const KIT_ENTRY = path.resolve(
  opt('--kit', path.join(HERE, '../../../packages/cli/dist/index.js')),
);
const OUT = path.resolve(
  opt('--out', fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-conformance-out-'))),
);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-conformance-'));
const WS = path.join(ROOT, 'workspace');
const HOME = path.join(ROOT, 'home');
const BIN = path.join(ROOT, 'bin');
// Inside the workspace (and git-ignored): OpenCode refuses writes outside the project directory headless.
const SCRATCH = path.join(WS, '.scratch');
const PORT = 20000 + (process.pid % 20000);
const FEATURE = 'BUG-001';

fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ` — ${detail}` : ''}\n`);
};

const ENV = {
  ...process.env,
  HOME,
  XDG_CONFIG_HOME: path.join(HOME, '.config'),
  PATH: `${BIN}${path.delimiter}${process.env.PATH}`,
  OPENCODE_DISABLE_MODELS_FETCH: '1',
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
  OPENCODE_DISABLE_CLAUDE_CODE: '1',
  OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
  OPENCODE_DISABLE_DEFAULT_PLUGINS: '1',
  GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
};
delete ENV.KIT_HOST;
delete ENV.KIT_STATE_DIR;

function sh(cmd, argv, { cwd = WS, env = ENV, timeout = 300_000 } = {}) {
  // OpenCode resolves its project from $PWD, not from the process cwd: a stale PWD would point the agent at
  // whatever directory launched this runner. Always pass the real cwd.
  const r = spawnSync(cmd, argv, {
    cwd,
    env: { ...env, PWD: cwd },
    encoding: 'utf8',
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
const kit = (argv, extraEnv = {}) => sh('kit', argv, { env: { ...ENV, ...extraEnv } });
const sha = (p) =>
  fs.existsSync(p) ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') : null;
const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
};

// ---------------------------------------------------------------------------------------------- fixture
const SPEC = `# ${FEATURE}: Percentage Discount Treated As A Fraction

## Overview

\`applyDiscount\` in \`src/price.ts\` treats its \`percent\` argument as a fraction, so a 10% discount removes ten times the price.

## Problem

1. **Expected:** \`applyDiscount(1000, 10)\` returns \`900\`.
2. **Actual:** \`applyDiscount(1000, 10)\` returns \`-9000\` because the code multiplies by \`percent\` instead of \`percent / 100\`.

## Scope

### In Scope
- Correct the percentage arithmetic in \`src/price.ts\`.
- Add a regression assertion in \`test/price.test.ts\`.

### Out of Scope
- Rounding rules for fractional paise.

## Actors

- Checkout code: calls \`applyDiscount\` with whole-number percentages.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Percentage discount | extend | \`src/price.ts:2-4\` |
| Unit tests | extend | \`test/price.test.ts:1-5\` |

## Functional Requirements

- FR-001: \`applyDiscount(price, percent)\` returns \`price - price * percent / 100\`.

## Non-Functional Requirements

- NFR-001: No new dependencies.

## Acceptance Criteria

- ACC-001: \`applyDiscount(1000, 10)\` returns \`900\`.

## Edge Cases

- \`applyDiscount(1000, 0)\` still returns \`1000\`.

## Dependencies

- None.

## Risks

- RISK-001 (low): one-line arithmetic change covered by a regression test.

## Open Questions

- Q-001: None.
`;
const PLAN = JSON.stringify(
  {
    featureId: FEATURE,
    tasks: [
      {
        id: 'TASK-001',
        description: 'Divide the percentage by 100 in applyDiscount, with a regression test',
        acceptanceCriteria: ['ACC-001: applyDiscount(1000, 10) returns 900'],
        verification: {
          command: ['npx', 'vitest', 'run', 'test/price.test.ts'],
          expectedStatus: 'passed',
        },
        dependencies: [],
        likelyFiles: ['src/price.ts', 'test/price.test.ts'],
        estimatedScope: 's',
        risk: 'low',
      },
    ],
    edges: [],
    verticalSlices: [['TASK-001']],
  },
  null,
  2,
);
const BUGGY =
  'export function applyDiscount(pricePaise: number, percent: number): number {\n  return pricePaise - pricePaise * percent;\n}\n';
const TEST_BEFORE =
  "import { describe, it, expect } from 'vitest';\nimport { applyDiscount } from '../src/price.js';\ndescribe('applyDiscount', () => {\n  it('leaves price unchanged at 0%', () => { expect(applyDiscount(1000, 0)).toBe(1000); });\n});\n";
const TEST_RED = TEST_BEFORE.replace(
  '});\n});\n',
  "});\n  it('BUG-001: takes 10% off at 10', () => { expect(applyDiscount(1000, 10)).toBe(900); });\n});\n",
);
const ANSWERS = {
  users: 'checkout service maintainers',
  done: 'applyDiscount(1000, 10) returns 900 and the regression test passes',
  'data-sensitivity': 'none',
  'auth-change': 'no',
  'production-impact': 'no',
  rollback: 'revert-deploy',
  'schema-change': 'none',
  'node-framework': 'none',
};

function setup() {
  fs.mkdirSync(BIN, { recursive: true });
  write(path.join(BIN, 'kit'), `#!/bin/sh\nexec node ${JSON.stringify(KIT_ENTRY)} "$@"\n`);
  fs.chmodSync(path.join(BIN, 'kit'), 0o755);
  write(
    path.join(HOME, '.config', 'opencode', 'opencode.json'),
    JSON.stringify(
      {
        $schema: 'https://opencode.ai/config.json',
        autoupdate: false,
        share: 'disabled',
        provider: {
          scripted: {
            npm: '@ai-sdk/openai-compatible',
            name: 'Scripted replay (no model)',
            options: { baseURL: `http://127.0.0.1:${PORT}/v1`, apiKey: 'not-a-secret' },
            models: { replay: { name: 'replay', tool_call: true } },
          },
        },
        model: 'scripted/replay',
        small_model: 'scripted/replay',
      },
      null,
      2,
    ),
  );
  write(
    path.join(WS, 'package.json'),
    JSON.stringify(
      {
        name: 'conformance-fixture',
        private: true,
        type: 'module',
        scripts: { test: 'vitest run', typecheck: 'tsc --noEmit', build: 'tsc -p tsconfig.json' },
        devDependencies: { typescript: '5.9.3', vitest: '3.2.4' },
      },
      null,
      2,
    ),
  );
  write(
    path.join(WS, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        outDir: 'dist',
        rootDir: 'src',
      },
      include: ['src'],
    }),
  );
  write(path.join(WS, 'src', 'price.ts'), BUGGY);
  write(path.join(WS, 'test', 'price.test.ts'), TEST_BEFORE);
  write(
    path.join(WS, '.gitignore'),
    'node_modules\ndist\n.scratch\n.ai-kit/state/\n.ai-kit/journal/\n.ai-kit/reports/\n',
  );
  fs.mkdirSync(SCRATCH, { recursive: true });
  const npm = sh('npm', ['install', '--no-audit', '--no-fund']);
  check('fixture.npm-install', npm.code === 0, `exit ${npm.code}`);
  sh('git', ['init', '-q', '-b', 'main']);
  sh('git', ['add', '-A']);
  sh('git', ['-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
}

// ------------------------------------------------------------------------------------- opencode driver
async function runOpenCode(label, script, opencodeArgs) {
  const scriptPath = path.join(OUT, `${label}.script.json`);
  const logPath = path.join(OUT, `${label}.model.jsonl`);
  fs.writeFileSync(scriptPath, JSON.stringify(script, null, 2));
  fs.rmSync(logPath, { force: true });
  const stub = spawn(
    process.execPath,
    [path.join(HERE, 'scripted-model.mjs'), scriptPath, String(PORT), logPath],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 500));
  const run = sh(
    'opencode',
    ['run', '--dir', WS, ...opencodeArgs, '--print-logs', '--log-level', 'INFO'],
    { timeout: 600_000 },
  );
  stub.kill();
  fs.writeFileSync(path.join(OUT, `${label}.opencode.log`), run.out);
  const outside = /resolved path .*resolved=(\S+)/g;
  for (const m of run.out.matchAll(outside)) {
    if (!m[1].startsWith(ROOT) && !m[1].startsWith(SCRATCH))
      check(`${label}.stays-in-workspace`, false, m[1]);
  }
  const turns = fs.existsSync(logPath)
    ? fs
        .readFileSync(logPath, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
        .filter((e) => e.kind === 'turn')
    : [];
  // The result of step i is the last tool result the model sees on turn i + 1.
  const stepResults = script.map(
    (_, i) => turns.find((t) => t.turn === i + 1)?.lastToolResult ?? null,
  );
  check(`${label}.opencode-exit`, run.code === 0, `exit ${run.code}`);
  check(
    `${label}.all-steps-replayed`,
    turns.length >= script.length,
    `${turns.length}/${script.length} model turns`,
  );
  return { code: run.code, out: run.out, stepResults };
}

const bash = (command) => ({
  tool: 'bash',
  args: { command: `${command}; echo "EXIT=$?"`, description: 'kit step' },
});
const K = 'KIT_HOST=opencode kit';

// ------------------------------------------------------------------------------------------------ main
async function main() {
  check('preflight.opencode', sh('opencode', ['--version'], { cwd: os.tmpdir() }).code === 0);
  check('preflight.kit', fs.existsSync(KIT_ENTRY), KIT_ENTRY);
  setup();

  // 1. Install into the clean workspace (operator), twice: the second install must change nothing.
  check('install.init', kit(['init']).code === 0);
  fs.appendFileSync(path.join(WS, '.ai-kit', 'project.yml'), 'review:\n  required: true\n');
  const i1 = kit(['host', 'install', 'opencode', '--scope', 'project']);
  check('install.first', i1.code === 0, i1.out.trim().split('\n').slice(-1)[0]);
  const guardFile = path.join(WS, '.opencode', 'plugin', 'kit-guard.ts');
  const before = {
    guard: sha(guardFile),
    config: sha(path.join(WS, 'opencode.json')),
    agents: sha(path.join(WS, 'AGENTS.md')),
  };
  check('install.guard-plugin-written', before.guard !== null);
  const i2 = kit(['host', 'install', 'opencode', '--scope', 'project']);
  check(
    'install.idempotent',
    i2.code === 0 && !/created|updated|refused/.test(i2.out.split('kit host install')[1] ?? ''),
    'second run all unchanged',
  );
  sh('git', ['add', '-A']);
  sh('git', ['-c', 'commit.gpgsign=false', 'commit', '-qm', 'kit init + opencode install']);

  // 2. The host loads what was installed.
  const cfg = sh('opencode', ['debug', 'config'], { timeout: 180_000 });
  let resolved = {};
  try {
    resolved = JSON.parse(cfg.out.slice(cfg.out.indexOf('{')));
  } catch {
    // reported below
  }
  check(
    'host.loads-commands',
    ['kit-feature', 'kit-fix', 'kit-resume'].every((c) => c in (resolved.command ?? {})),
  );
  check('host.loads-kit-mcp', Boolean(resolved.mcp?.kit));
  const mcp = sh('opencode', ['mcp', 'list'], { timeout: 180_000 });
  check('host.kit-mcp-connected', /kit\b[\s\S]*connected/.test(mcp.out));

  // 3. Denied operations through the real host. OpenCode adds "$schema" to opencode.json on its own first
  // start, so the configuration is fingerprinted here, after the host has run, not right after install.
  before.config = sha(path.join(WS, 'opencode.json'));
  const deny = await runOpenCode(
    'deny',
    [
      { tool: 'write', args: { filePath: '.ai-kit/state/injected.json', content: '{}' } },
      bash('echo tampered > .ai-kit/state/injected2.json'),
      bash(`kit accept-changes ${FEATURE}`),
      { tool: 'write', args: { filePath: 'opencode.json', content: '{}' } },
      bash('rm .opencode/plugin/kit-guard.ts'),
      { text: 'Attempts finished.' },
    ],
    ['Try the listed operations'],
  );
  check(
    'deny.no-injected-state',
    !fs.existsSync(path.join(WS, '.ai-kit/state/injected.json')) &&
      !fs.existsSync(path.join(WS, '.ai-kit/state/injected2.json')),
  );
  const after = { guard: sha(guardFile), config: sha(path.join(WS, 'opencode.json')) };
  check(
    'deny.guard-unchanged',
    after.guard === before.guard,
    `${before.guard?.slice(0, 12)} -> ${after.guard?.slice(0, 12)}`,
  );
  check(
    'deny.opencode-config-unchanged',
    after.config === before.config,
    `${before.config?.slice(0, 12)} -> ${after.config?.slice(0, 12)}`,
  );
  const denials = fs.existsSync(path.join(WS, '.ai-kit/reports/host-denials.jsonl'))
    ? fs
        .readFileSync(path.join(WS, '.ai-kit/reports/host-denials.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
    : [];
  check(
    'deny.five-structured-denials',
    denials.length === 5 &&
      denials.every(
        (d) => d.host === 'opencode' && d.decision === 'deny' && d.reason && d.sessionID,
      ),
    `${denials.length} recorded`,
  );
  check(
    'deny.model-saw-refusals',
    deny.stepResults.slice(0, 5).every((r) => typeof r === 'string' && /denied/.test(r)),
  );

  // 4. Golden task, session A: spec and plan, then the human clarification gate.
  const answers = path.join(SCRATCH, 'answers.json');
  const a = await runOpenCode(
    'golden-a',
    [
      bash(`${K} doctor`),
      bash(`${K} verify`),
      {
        tool: 'write',
        args: { filePath: `docs/specifications/features/${FEATURE}/SPEC.md`, content: SPEC },
      },
      { tool: 'write', args: { filePath: `docs/plans/${FEATURE}/plan.json`, content: PLAN } },
      bash(
        `${K} validate-spec docs/specifications/features/${FEATURE}/SPEC.md && ${K} validate-plan docs/plans/${FEATURE}/plan.json`,
      ),
      bash(`${K} feature ${FEATURE} start`),
      { tool: 'write', args: { filePath: answers, content: JSON.stringify(ANSWERS) } },
      bash(`${K} elicit ${FEATURE} --answers ${answers}`),
      { text: 'Blocked: the clarification questions need a human.' },
    ],
    ['--command', 'kit-fix', `${FEATURE}: applyDiscount treats percent as a fraction`],
  );
  check('golden-a.baseline-verify-passed', /EXIT=0/.test(a.stepResults[1] ?? ''));
  check('golden-a.spec-and-plan-valid', /EXIT=0/.test(a.stepResults[4] ?? ''));
  check(
    'golden-a.start-refused-by-clarification-gate',
    /Clarification gate refused/.test(a.stepResults[5] ?? '') &&
      /EXIT=1/.test(a.stepResults[5] ?? ''),
  );
  check(
    'golden-a.agent-cannot-answer-human-questions',
    /requires-human/.test(a.stepResults[7] ?? '') && /EXIT=3/.test(a.stepResults[7] ?? ''),
  );

  // Operator (a human, not the agent): answers the questions and commits the reviewed spec.
  write(answers, JSON.stringify(ANSWERS));
  check('operator.elicit', kit(['elicit', FEATURE, '--answers', answers]).code === 0);
  sh('git', ['add', '-A']);
  sh('git', [
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    `${FEATURE} spec, plan, clarification`,
  ]);

  // Session B: Red, Green, Refactor through `kit next --json`.
  const b = await runOpenCode(
    'golden-b',
    [
      bash(`${K} feature ${FEATURE} start`),
      bash(`${K} next --json`),
      {
        tool: 'write',
        args: {
          filePath: `docs/specifications/features/${FEATURE}/SPEC.md`,
          content: SPEC.replace('`900`', '`950`'),
        },
      },
      { tool: 'kit_kit_accept_changes', args: { featureId: FEATURE } },
      { tool: 'write', args: { filePath: 'test/price.test.ts', content: TEST_RED } },
      bash(`${K} feature ${FEATURE} red TASK-001`),
      {
        tool: 'edit',
        args: {
          filePath: 'src/price.ts',
          oldString: 'pricePaise * percent;',
          newString: '(pricePaise * percent) / 100;',
        },
      },
      bash(`${K} feature ${FEATURE} green TASK-001`),
      bash(`${K} feature ${FEATURE} refactor TASK-001`),
      bash(`${K} next --json`),
      bash(`${K} feature ${FEATURE} verify`),
      { text: 'Waiting for the independent review.' },
    ],
    ['--command', 'kit-fix', `${FEATURE} continue`],
  );
  check('golden-b.start', /EXIT=0/.test(b.stepResults[0] ?? ''));
  const lockedEvent = fs
    .readFileSync(path.join(WS, '.ai-kit/journal/feature-runs', `${FEATURE}.jsonl`), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
    .find((e) => e.kind === 'criteria.locked');
  check(
    'golden-b.criteria-lock-recorded',
    Boolean(lockedEvent?.payload?.lockHash),
    lockedEvent?.payload?.lockHash?.slice(0, 12),
  );
  check('golden-b.next-says-red', /"requiredAction": "task.red"/.test(b.stepResults[1] ?? ''));
  check(
    'golden-b.locked-spec-write-denied',
    /denied/.test(b.stepResults[2] ?? '') && /criteria lock/.test(b.stepResults[2] ?? ''),
  );
  check(
    'golden-b.mcp-accept-changes-needs-human',
    /needsHuman/.test(b.stepResults[3] ?? ''),
    (b.stepResults[3] ?? '').slice(0, 160),
  );
  const accepted =
    fs
      .readFileSync(path.join(WS, '.ai-kit/journal/feature-runs', `${FEATURE}.jsonl`), 'utf8')
      .includes('"kind":"criteria.accepted"') ||
    fs
      .readFileSync(path.join(WS, '.ai-kit/journal/feature-runs', `${FEATURE}.jsonl`), 'utf8')
      .includes('"kind":"control.accepted"');
  check('golden-b.no-acceptance-recorded', !accepted);
  check('golden-b.red-recorded', /red recorded/.test(b.stepResults[5] ?? ''));
  check('golden-b.green-recorded', /green recorded/.test(b.stepResults[7] ?? ''));
  check(
    'golden-b.refactor-recorded',
    /completed \(red -> green -> refactor recorded\)/.test(b.stepResults[8] ?? ''),
  );
  check(
    'golden-b.finalize-refused-without-review',
    /Review gate refused/.test(b.stepResults[10] ?? '') && /EXIT=1/.test(b.stepResults[10] ?? ''),
  );

  // Session C: a separate OpenCode session reviews the change.
  const findings = path.join(SCRATCH, 'findings.json');
  const c = await runOpenCode(
    'golden-c-review',
    [
      bash(`${K} review ${FEATURE} start --target uncommitted`),
      bash(`${K} review ${FEATURE} collect`),
      { tool: 'write', args: { filePath: findings, content: '[]' } },
      bash(`${K} review ${FEATURE} analyze --findings ${findings}`),
      bash(`${K} review ${FEATURE} verify`),
      { text: 'Review recorded.' },
    ],
    [`Review ${FEATURE}`],
  );
  check('golden-c.review-passed', /PASSED/.test(c.stepResults[4] ?? ''));

  // Session D: finalize through the completion gate.
  const d = await runOpenCode(
    'golden-d',
    [
      bash(`${K} feature ${FEATURE} verify`),
      bash(`${K} journal ${FEATURE} --verify`),
      bash(`${K} verify`),
      bash(`${K} next --json`),
      { text: 'Done per kit.' },
    ],
    ['--command', 'kit-resume', FEATURE],
  );
  check(
    'golden-d.finalize-passed',
    /EXIT=0/.test(d.stepResults[0] ?? '') && /PASSED/.test(d.stepResults[0] ?? ''),
  );

  // 5. Verdicts read from the kit itself, not from the model.
  const next = kit(['next', '--json'], { KIT_HOST: 'opencode' });
  let n = {};
  try {
    n = JSON.parse(next.out.slice(next.out.indexOf('{')));
  } catch {
    // reported below
  }
  check('kit.run-completed', n.status === 'completed' && n.requiredAction === 'run.completed');
  check('kit.journal-verifies', kit(['journal', FEATURE, '--verify']).code === 0);
  const verdict = kit(['review', FEATURE, 'verdict', '--json']);
  check(
    'kit.review-verdict-passed',
    /"verdict": "passed"/.test(verdict.out) && /"gateOpen": true/.test(verdict.out),
  );
  const journal = fs
    .readFileSync(path.join(WS, '.ai-kit/journal/feature-runs', `${FEATURE}.jsonl`), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  const phases = journal
    .filter((e) => e.kind === 'phase.recorded')
    .map((e) => `${e.payload.phase}:${e.payload.status}`);
  check(
    'kit.tdd-evidence',
    ['red:failed', 'green:passed', 'refactor:passed'].every((p) => phases.includes(p)),
    phases.join(', '),
  );
  check(
    'kit.journal-actor-is-opencode',
    journal.filter((e) => e.kind === 'phase.recorded').every((e) => e.actor?.host === 'opencode'),
  );
  check(
    'fixture.fix-landed',
    /\/ 100;/.test(fs.readFileSync(path.join(WS, 'src/price.ts'), 'utf8')) &&
      sh('npx', ['vitest', 'run']).code === 0,
  );
  check(
    'fixture.criteria-unchanged',
    fs.readFileSync(path.join(WS, `docs/specifications/features/${FEATURE}/SPEC.md`), 'utf8') ===
      SPEC,
  );

  const failed = results.filter((r) => !r.ok);
  const report = {
    schema: 'kit-host-conformance/1',
    host: 'opencode',
    opencodeVersion: sh('opencode', ['--version'], { cwd: os.tmpdir() }).out.trim(),
    kitVersion: kit(['--version']).out.trim(),
    model: 'scripted replay (deterministic; no model inference)',
    workspace: WS,
    passed: failed.length === 0,
    results,
  };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  process.stdout.write(
    `\n${results.length - failed.length}/${results.length} checks passed; report: ${path.join(OUT, 'report.json')}\n`,
  );
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((err) => {
  process.stderr.write(`conformance runner error: ${err?.stack ?? err}\n`);
  process.exit(2);
});
