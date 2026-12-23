// tooling/host-conformance/codex/run.mjs
//
// Codex host conformance runner, level 0 (runtime instruction delivery) (HOST_CONFORMANCE.md).
//
// What is real: the Codex CLI (headless `codex exec`), the kit CLI, the file `kit host install codex`
// writes, and Codex's configuration loader. What is NOT real: the model. A local replay of the OpenAI
// Responses API (responses-replay.mjs) answers with a fixed script, so the run is deterministic and
// needs no credentials. A pass shows that the installed instructions reach the model in a real Codex
// session and that a session without the install does not see them. It says nothing about how a real
// model follows the procedure, and Codex has no kit-installed commands, MCP config or guard hooks.
//
// usage: node tooling/host-conformance/codex/run.mjs --kit <packages/cli/dist/index.js>
//          [--codex-version <pinned version>] [--out <dir>]
//        requires `codex` on PATH (@openai/codex), node >= 22, git.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReplayServer } from './responses-replay.mjs';
import { codexArgs, codexEnv, runCodex } from './codex-session.mjs';
import { PROMPT, SCRIPT, sessionVerdicts } from './verdicts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const KIT_ENTRY = path.resolve(opt('--kit', path.join(HERE, '../../../packages/cli/dist/index.js')));
const PINNED_VERSION = opt('--codex-version', null);
const OUT = path.resolve(
  opt('--out', path.join(os.tmpdir(), `kit-codex-conformance-out-${process.pid}`)),
);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-codex-conformance-'));
const WS = path.join(ROOT, 'workspace');
const HOME = path.join(ROOT, 'home');
const BIN = path.join(ROOT, 'bin');
const CODEX_HOME = path.join(HOME, '.codex');
const PLAIN_WS = path.join(ROOT, 'workspace-baseline');
const PLAIN_HOME = path.join(ROOT, 'home-baseline');
const PLAIN_CODEX_HOME = path.join(PLAIN_HOME, '.codex');
const SYSTEM_DIRS = ['/usr/local/bin', '/usr/bin', '/bin'];
const AGENTS_FILE = path.join(CODEX_HOME, 'AGENTS.md');

const results = [];
function check(id, ok, detail) {
  results.push({ id, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ` — ${detail}` : ''}\n`);
}

/** The environment given to kit commands: a scratch HOME and the kit on PATH. */
const KIT_ENV = {
  HOME,
  PATH: [BIN, path.dirname(process.execPath), ...SYSTEM_DIRS].join(path.delimiter),
  XDG_CONFIG_HOME: path.join(HOME, '.config'),
  GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
};

function sh(cmd, argv, cwd = WS, env = KIT_ENV) {
  const r = spawnSync(cmd, argv, { cwd, env, encoding: 'utf8', timeout: 60_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const kit = (argv) => sh('kit', argv);
const lastLine = (out) => out.trim().split('\n').slice(-1)[0];

function setupWorkspace() {
  for (const dir of [OUT, WS, HOME, BIN, CODEX_HOME, PLAIN_WS, PLAIN_HOME, PLAIN_CODEX_HOME])
    fs.mkdirSync(dir, { recursive: true });
  const shim = `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(KIT_ENTRY)} "$@"\n`;
  fs.writeFileSync(path.join(BIN, 'kit'), shim, { mode: 0o755 });
  for (const dir of [WS, PLAIN_WS]) {
    const pkg = { name: 'conformance-fixture', private: true, scripts: { test: 'node --test' } };
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
    sh('git', ['init', '-q', '-b', 'main'], dir);
  }
}

function preflight() {
  const codexBin =
    (process.env.PATH ?? '')
      .split(path.delimiter)
      .map((dir) => path.join(dir, 'codex'))
      .find((file) => fs.existsSync(file)) ?? null;
  const version = codexBin
    ? sh(codexBin, ['--version'], os.tmpdir(), { ...process.env }).out.trim()
    : '';
  const parsed = /(\d+\.\d+\.\d+)/.exec(version)?.[1] ?? '';
  check('preflight.codex', parsed !== '', version || 'codex is not on PATH');
  if (PINNED_VERSION) check('preflight.codex-pin', parsed === PINNED_VERSION, `pin ${PINNED_VERSION}`);
  check('preflight.kit', fs.existsSync(KIT_ENTRY), KIT_ENTRY);
  return { codexBin, version: parsed };
}

/** Installs through the default (user) scope twice: the second run must change nothing. */
function runInstall() {
  check('install.init', kit(['init']).code === 0);
  const first = kit(['host', 'install', 'codex']);
  check('install.first', first.code === 0, lastLine(first.out));
  const body = fs.existsSync(AGENTS_FILE) ? fs.readFileSync(AGENTS_FILE, 'utf8') : '';
  check('install.agents-file', body.includes('KIT_HOST=codex'), AGENTS_FILE);
  const second = kit(['host', 'install', 'codex']);
  check(
    'install.idempotent',
    second.code === 0 && !/created|updated|refused/.test(second.out),
    'second run all unchanged',
  );
}

function writeCodexConfig(dir, port) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'config.toml'),
    [
      'model = "scripted"',
      'model_provider = "scripted"',
      'approval_policy = "never"',
      'sandbox_mode = "read-only"',
      '',
      '[model_providers.scripted]',
      'name = "scripted"',
      `base_url = "http://127.0.0.1:${port}/v1"`,
      'env_key = "SCRIPTED_KEY"',
      'wire_api = "responses"',
      '',
    ].join('\n'),
  );
}

function readLog(logPath) {
  if (!fs.existsSync(logPath)) return [];
  return fs
    .readFileSync(logPath, 'utf8')
    .trim()
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line));
}

async function runSession({ codexBin, cwd, home, codexHome, label, fileName }) {
  const logPath = path.join(OUT, fileName);
  const server = createReplayServer({ script: SCRIPT, logPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  writeCodexConfig(codexHome, server.address().port);
  const lastMessagePath = path.join(OUT, `last-message-${label}.txt`);
  const env = codexEnv({
    home,
    pathDirs: [BIN, path.dirname(process.execPath), path.dirname(codexBin), ...SYSTEM_DIRS],
    codexHome,
  });
  const argv = codexArgs({ prompt: PROMPT, outputLastMessage: lastMessagePath });
  const session = await runCodex(codexBin, argv, { cwd, env });
  await new Promise((resolve) => server.close(resolve));
  fs.writeFileSync(path.join(OUT, `session-${label}.stdout.txt`), session.stdout);
  fs.writeFileSync(path.join(OUT, `session-${label}.stderr.txt`), session.stderr);
  if (session.code !== 0)
    process.stdout.write(`codex ${label} stderr (tail):\n${session.stderr.slice(-2000)}\n`);
  const lastMessage = fs.existsSync(lastMessagePath)
    ? fs.readFileSync(lastMessagePath, 'utf8').trim()
    : null;
  return { ...session, lastMessage, entries: readLog(logPath) };
}

function finish(codexVersion) {
  const failed = results.filter((r) => !r.ok);
  const report = {
    schema: 'kit-host-conformance/1',
    host: 'codex',
    levels: [0],
    codexVersion,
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
  const { codexBin, version } = preflight();
  if (results.some((r) => !r.ok)) return finish(version);
  runInstall();
  const installed = await runSession({
    codexBin,
    cwd: WS,
    home: HOME,
    codexHome: CODEX_HOME,
    label: 'installed',
    fileName: 'installed.replay.jsonl',
  });
  for (const v of sessionVerdicts({ ...installed, baseline: false })) check(v.id, v.ok, v.detail);
  const baseline = await runSession({
    codexBin,
    cwd: PLAIN_WS,
    home: PLAIN_HOME,
    codexHome: PLAIN_CODEX_HOME,
    label: 'baseline',
    fileName: 'baseline.replay.jsonl',
  });
  for (const v of sessionVerdicts({ ...baseline, baseline: true })) check(v.id, v.ok, v.detail);
  return finish(version);
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`conformance runner error: ${err?.stack ?? err}\n`);
    process.exit(2);
  },
);
