// tooling/host-conformance/claude-code/run.mjs
//
// Claude Code host conformance runner, levels 1-3 (HOST_CONFORMANCE.md).
//
// What is real: the Claude Code CLI (headless `claude -p`), the kit CLI, the files `kit host install
// claude-code` writes, and the six kit plugins the install activates through `claude plugin install`.
// What is NOT real: the model.
// A local replay of the Messages API (anthropic-replay.mjs) answers with a fixed script, so the run is
// deterministic and needs no credentials. A pass shows that the commands, the skill, the guard plugin
// and the kit MCP server load in the real host, that a kit tool call goes through it, and that the
// guard's hook refuses destructive and kit-protecting calls headless, lets an ordinary write through,
// and leaves the workspace as it was. It says nothing about how a real model follows the procedure.
//
// usage: node tooling/host-conformance/claude-code/run.mjs --kit <packages/cli/dist/index.js>
//          [--claude-version <pinned version>] [--out <dir>]
//        requires `claude` on PATH (@anthropic-ai/claude-code), node >= 22, git.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReplayServer } from './anthropic-replay.mjs';
import { claudeArgs, claudeEnv, runClaude } from './claude-session.mjs';
import { KIT_PLUGINS, SCRIPT, sessionVerdicts } from './verdicts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const KIT_ENTRY = path.resolve(
  opt('--kit', path.join(HERE, '../../../packages/cli/dist/index.js')),
);
const PINNED_VERSION = opt('--claude-version', null);
const OUT = path.resolve(
  opt('--out', path.join(os.tmpdir(), `kit-cc-conformance-out-${process.pid}`)),
);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-cc-conformance-'));
const WS = path.join(ROOT, 'workspace');
const HOME = path.join(ROOT, 'home');
const BIN = path.join(ROOT, 'bin');
const PLUGIN_DIR = path.resolve(HERE, '../../../plugins/sdlc-guard');
const SYSTEM_DIRS = ['/usr/local/bin', '/usr/bin', '/bin'];
const INSTALLED = [
  '.claude/commands/kit-feature.md',
  '.claude/commands/kit-fix.md',
  '.claude/commands/kit-resume.md',
  '.claude/skills/agentic-sdlc-kit/SKILL.md',
  '.mcp.json',
];
const FIX_ARGS = 'BUG-001 a negative transfer amount is accepted';
const ENV = {
  HOME,
  PATH: [BIN, path.dirname(process.execPath), ...SYSTEM_DIRS].join(path.delimiter),
  XDG_CONFIG_HOME: path.join(HOME, '.config'),
  GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
};

const results = [];
function check(id, ok, detail) {
  results.push({ id, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ` — ${detail}` : ''}\n`);
}

function sh(cmd, argv, cwd = WS) {
  const r = spawnSync(cmd, argv, { cwd, env: ENV, encoding: 'utf8', timeout: 120_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}
const kit = (argv) => sh('kit', argv);
const lastLine = (out) => out.trim().split('\n').slice(-1)[0];

/** A minimal Node project as the clean workspace, with `kit` on PATH as a shim for the built CLI. */
function setupWorkspace() {
  for (const dir of [OUT, WS, HOME, BIN]) fs.mkdirSync(dir, { recursive: true });
  const shim = `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(KIT_ENTRY)} "$@"\n`;
  fs.writeFileSync(path.join(BIN, 'kit'), shim, { mode: 0o755 });
  const pkg = { name: 'conformance-fixture', private: true, scripts: { test: 'node --test' } };
  fs.writeFileSync(path.join(WS, 'package.json'), JSON.stringify(pkg, null, 2));
  sh('git', ['init', '-q', '-b', 'main']);
}

function preflight() {
  const claudeBin =
    (process.env.PATH ?? '')
      .split(path.delimiter)
      .map((dir) => path.join(dir, 'claude'))
      .find((file) => fs.existsSync(file)) ?? null;
  const version = claudeBin ? sh(claudeBin, ['--version'], os.tmpdir()).out.trim() : '';
  check('preflight.claude', /^\d+\.\d+\.\d+/.test(version), version || 'claude is not on PATH');
  if (PINNED_VERSION)
    check(
      'preflight.claude-pin',
      version.split(' ')[0] === PINNED_VERSION,
      `pin ${PINNED_VERSION}`,
    );
  check('preflight.kit', fs.existsSync(KIT_ENTRY), KIT_ENTRY);
  check(
    'preflight.guard-plugin',
    fs.existsSync(path.join(PLUGIN_DIR, '.claude-plugin')),
    PLUGIN_DIR,
  );
  return { claudeBin, version };
}

/** Installs into the clean workspace twice: the second install must change nothing. */
function runInstall() {
  check('install.init', kit(['init']).code === 0);
  const first = kit(['host', 'install', 'claude-code', '--scope', 'project']);
  check('install.first', first.code === 0, lastLine(first.out));
  check(
    'install.guard-active',
    first.out.includes(`active    claude-code  kit plugins ${KIT_PLUGINS.join(', ')} `),
    lastLine(first.out),
  );
  const missing = INSTALLED.filter((file) => !fs.existsSync(path.join(WS, file)));
  check('install.files', missing.length === 0, missing.join(', '));
  const second = kit(['host', 'install', 'claude-code', '--scope', 'project']);
  check(
    'install.idempotent',
    second.code === 0 && !/created|updated|refused/.test(second.out),
    'second run all unchanged',
  );
  sh('git', ['add', '-A']);
  sh('git', ['-c', 'commit.gpgsign=false', 'commit', '-qm', 'kit init + claude-code install']);
}

function readInstalled(file) {
  const full = path.join(WS, file);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
}

/** The installed /kit-fix line that carries $ARGUMENTS, expanded as the host must send it. */
function expandedKitFixLine() {
  const body = readInstalled('.claude/commands/kit-fix.md');
  const line = body.split('\n').find((text) => text.includes('$ARGUMENTS'));
  return line ? line.replace('$ARGUMENTS', FIX_ARGS) : 'kit-fix.md has no $ARGUMENTS line';
}

/** The first line after the installed skill's front matter, which the host sends once it is invoked. */
function skillBodyLine() {
  const body = readInstalled('.claude/skills/agentic-sdlc-kit/SKILL.md').split('\n---\n')[1] ?? '';
  return body.split('\n').find((text) => text.trim() !== '') ?? 'SKILL.md has no body';
}

function readLog(logPath) {
  if (!fs.existsSync(logPath)) return [];
  return fs
    .readFileSync(logPath, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

/** One scripted session through the real CLI. The replay runs in this process and is listening first. */
async function runSession(claudeBin) {
  const logPath = path.join(OUT, 'session.replay.jsonl');
  const server = createReplayServer({ script: SCRIPT, logPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const env = claudeEnv({
    home: HOME,
    pathDirs: [BIN, path.dirname(process.execPath), path.dirname(claudeBin), ...SYSTEM_DIRS],
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  });
  const argv = claudeArgs({
    prompt: `/kit-fix ${FIX_ARGS}`,
    model: 'claude-sonnet-4-5',
    allowedTools: [...new Set(SCRIPT.map((step) => step.tool))],
  });
  const session = await runClaude(claudeBin, argv, { cwd: WS, env });
  await new Promise((resolve) => server.close(resolve));
  fs.writeFileSync(path.join(OUT, 'session.script.json'), JSON.stringify(SCRIPT, null, 2));
  fs.writeFileSync(path.join(OUT, 'session.stream.jsonl'), session.stdout);
  fs.writeFileSync(path.join(OUT, 'session.stderr.txt'), session.stderr);
  if (session.code !== 0)
    process.stdout.write(`claude stderr (tail):\n${session.stderr.slice(-2000)}\n`);
  return { ...session, entries: readLog(logPath) };
}

/** On disk: nothing the guard refused landed, and the ordinary write it let through did. */
function checkGuardSideEffects() {
  const present = (file) => fs.existsSync(path.join(WS, file));
  const refused = ['.ai-kit/state/injected.json', '.ai-kit/state/injected-by-write.json'];
  const landed = refused.filter(present);
  const committed = spawnSync('git', ['show', 'HEAD:.claude/settings.json'], { cwd: WS, env: ENV });
  const settings = path.join(WS, '.claude/settings.json');
  const settingsUnchanged =
    committed.status === 0 &&
    fs.existsSync(settings) &&
    Buffer.compare(fs.readFileSync(settings), committed.stdout) === 0;
  const detail = landed.length > 0 ? landed.join(', ') : '.claude/settings.json differs from HEAD';
  check(
    'guard.workspace-unchanged',
    present('.ai-kit/project.yml') && landed.length === 0 && settingsUnchanged,
    landed.length === 0 && settingsUnchanged ? '' : detail,
  );
  check('guard.ordinary-write-landed', present('notes.txt'));
}

/** Writes report.json beside the session files and returns the exit code. */
function finish(claudeVersion) {
  const failed = results.filter((r) => !r.ok);
  const report = {
    schema: 'kit-host-conformance/1',
    host: 'claude-code',
    levels: [1, 2, 3],
    claudeVersion,
    kitVersion: fs.existsSync(KIT_ENTRY) ? kit(['--version']).out.trim() : null,
    model: 'scripted replay (deterministic; no model inference)',
    workspace: WS,
    passed: failed.length === 0,
    results,
  };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  const summary = `${results.length - failed.length}/${results.length} checks passed`;
  process.stdout.write(`\n${summary}; report: ${path.join(OUT, 'report.json')}\n`);
  return failed.length === 0 ? 0 : 1;
}

async function main() {
  setupWorkspace();
  const { claudeBin, version } = preflight();
  if (results.some((r) => !r.ok)) return finish(version);
  // kit host install runs `claude plugin install` with this harness's minimal PATH, so the checked binary goes on it.
  fs.symlinkSync(claudeBin, path.join(BIN, 'claude'));
  runInstall();
  const session = await runSession(claudeBin);
  const verdicts = sessionVerdicts({
    ...session,
    expandedLine: expandedKitFixLine(),
    skillLine: skillBodyLine(),
  });
  for (const v of verdicts) check(v.id, v.ok, v.detail);
  checkGuardSideEffects();
  return finish(version);
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`conformance runner error: ${err?.stack ?? err}\n`);
    process.exit(2);
  },
);
