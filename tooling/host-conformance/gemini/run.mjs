// tooling/host-conformance/gemini/run.mjs
//
// Gemini CLI host conformance runner, levels 0 and 2 (HOST_CONFORMANCE.md).
//
// What is real: the Gemini CLI (headless `gemini -p`), the kit CLI, the files
// `kit host install gemini` writes, Gemini CLI's configuration loader and MCP client. What is
// NOT real: the model. A local replay of the Gemini API (gemini-replay.mjs) answers with a
// fixed script, so the run is deterministic and needs no credentials. A pass shows that the
// installed instructions reach the model in a real Gemini CLI session, that the kit MCP server
// connects and its tools reach the model, and that a scripted kit tool call answers. It says
// nothing about how a real model follows the procedure. Gemini CLI gets no kit-installed
// commands or skills, so level 1 is not claimed.
//
// usage: node tooling/host-conformance/gemini/run.mjs --kit <packages/cli/dist/index.js>
//          [--gemini-version <pinned version>] [--out <dir>]
//        requires `gemini` on PATH (@google/gemini-cli), node >= 22, git.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReplayServer } from './gemini-replay.mjs';
import { geminiArgs, geminiEnv, runGemini } from './gemini-session.mjs';
import { BASELINE_SCRIPT, SCRIPT, PROMPT, sessionVerdicts } from './verdicts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const KIT_ENTRY = path.resolve(
  opt('--kit', path.join(HERE, '../../../packages/cli/dist/index.js')),
);
const PINNED_VERSION = opt('--gemini-version', null);
const OUT = path.resolve(
  opt('--out', path.join(os.tmpdir(), `kit-gemini-conformance-out-${process.pid}`)),
);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-gemini-conformance-'));
const WS = path.join(ROOT, 'workspace');
const HOME = path.join(ROOT, 'home');
const BIN = path.join(ROOT, 'bin');
const PLAIN_WS = path.join(ROOT, 'workspace-baseline');
const PLAIN_HOME = path.join(ROOT, 'home-baseline');
const SYSTEM_DIRS = ['/usr/local/bin', '/usr/bin', '/bin'];
const GEMINI_DIR = (home) => path.join(home, '.gemini');
const SETTINGS = (home) => path.join(GEMINI_DIR(home), 'settings.json');
const GEMINI_MD = path.join(GEMINI_DIR(HOME), 'GEMINI.md');
const PRESEEDED_SETTINGS = {
  security: { auth: { selectedType: 'gemini-api-key' }, folderTrust: { enabled: false } },
  general: { checkpointing: { enabled: false } },
};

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
  const stdout = r.stdout ?? '';
  const stderr = r.stderr ?? '';
  return { code: r.status ?? -1, stdout, stderr, out: `${stdout}${stderr}` };
}

const kit = (argv) => sh('kit', argv);
const lastLine = (out) => out.trim().split('\n').slice(-1)[0];
const readSettings = (home) => JSON.parse(fs.readFileSync(SETTINGS(home), 'utf8'));

function setupWorkspace() {
  for (const dir of [OUT, WS, HOME, BIN, PLAIN_WS, PLAIN_HOME])
    fs.mkdirSync(dir, { recursive: true });
  const shim = `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(KIT_ENTRY)} "$@"\n`;
  fs.writeFileSync(path.join(BIN, 'kit'), shim, { mode: 0o755 });
  // The CLI needs an auth method to start; the kit installer must preserve these settings.
  for (const home of [HOME, PLAIN_HOME]) {
    fs.mkdirSync(GEMINI_DIR(home), { recursive: true });
    fs.writeFileSync(SETTINGS(home), JSON.stringify(PRESEEDED_SETTINGS, null, 2));
  }
  for (const dir of [WS, PLAIN_WS]) {
    const pkg = { name: 'conformance-fixture', private: true, scripts: { test: 'node --test' } };
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
    sh('git', ['init', '-q', '-b', 'main'], dir);
  }
}

function preflight() {
  const geminiBin =
    (process.env.PATH ?? '')
      .split(path.delimiter)
      .map((dir) => path.join(dir, 'gemini'))
      .find((file) => fs.existsSync(file)) ?? null;
  const env = {
    ...process.env,
    PATH: [path.dirname(process.execPath), process.env.PATH ?? ''].join(path.delimiter),
  };
  const version = geminiBin ? sh(geminiBin, ['--version'], os.tmpdir(), env).stdout.trim() : '';
  const parsed = /(\d+\.\d+\.\d+)/.exec(version)?.[1] ?? '';
  check('preflight.gemini', parsed !== '', version || 'gemini is not on PATH');
  if (PINNED_VERSION)
    check('preflight.gemini-pin', parsed === PINNED_VERSION, `pin ${PINNED_VERSION}`);
  check('preflight.kit', fs.existsSync(KIT_ENTRY), KIT_ENTRY);
  return { geminiBin, version: parsed };
}

/** Installs through the default (user) scope twice: the second run must change nothing. */
function runInstall() {
  check('install.init', kit(['init']).code === 0);
  const first = kit(['host', 'install', 'gemini']);
  check('install.first', first.code === 0, lastLine(first.stdout));
  const body = fs.existsSync(GEMINI_MD) ? fs.readFileSync(GEMINI_MD, 'utf8') : '';
  check('install.gemini-md', body.includes('KIT_HOST=gemini'), GEMINI_MD);
  const settings = readSettings(HOME);
  const mcp = settings.mcpServers?.kit;
  check(
    'install.mcp-config',
    mcp?.command === path.join(BIN, 'kit') && mcp?.args?.includes('mcp'),
    JSON.stringify(mcp ?? null).slice(0, 200),
  );
  check(
    'install.preserves-settings',
    settings.security?.auth?.selectedType === 'gemini-api-key' &&
      settings.security?.folderTrust?.enabled === false &&
      settings.general?.checkpointing?.enabled === false,
    'auth, folder trust and checkpointing settings kept',
  );
  const settingsBefore = fs.readFileSync(SETTINGS(HOME), 'utf8');
  const second = kit(['host', 'install', 'gemini']);
  const settingsAfter = fs.readFileSync(SETTINGS(HOME), 'utf8');
  check(
    'install.idempotent',
    second.code === 0 &&
      !/created|updated|refused/.test(second.stdout) &&
      settingsAfter === settingsBefore,
    'second run all unchanged',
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

async function runSession({ geminiBin, cwd, home, label, script, fileName }) {
  const logPath = path.join(OUT, fileName);
  const server = createReplayServer({ script, logPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const env = geminiEnv({
    home,
    pathDirs: [BIN, path.dirname(process.execPath), path.dirname(geminiBin), ...SYSTEM_DIRS],
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  });
  const session = await runGemini(geminiBin, geminiArgs({ prompt: PROMPT }), { cwd, env });
  await new Promise((resolve) => server.close(resolve));
  fs.writeFileSync(path.join(OUT, `session-${label}.stdout.txt`), session.stdout);
  fs.writeFileSync(path.join(OUT, `session-${label}.stderr.txt`), session.stderr);
  if (session.code !== 0)
    process.stdout.write(`gemini ${label} stderr (tail):\n${session.stderr.slice(-2000)}\n`);
  return { ...session, entries: readLog(logPath) };
}

function finish(geminiVersion) {
  const failed = results.filter((r) => !r.ok);
  const report = {
    schema: 'kit-host-conformance/1',
    host: 'gemini',
    levels: [0, 2],
    geminiVersion,
    kitVersion: fs.existsSync(KIT_ENTRY) ? kit(['--version']).stdout.trim() : null,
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
  const { geminiBin, version } = preflight();
  if (results.some((r) => !r.ok)) return finish(version);
  runInstall();
  const installed = await runSession({
    geminiBin,
    cwd: WS,
    home: HOME,
    label: 'installed',
    script: SCRIPT,
    fileName: 'installed.replay.jsonl',
  });
  for (const v of sessionVerdicts({ ...installed, baseline: false })) check(v.id, v.ok, v.detail);
  const baseline = await runSession({
    geminiBin,
    cwd: PLAIN_WS,
    home: PLAIN_HOME,
    label: 'baseline',
    script: BASELINE_SCRIPT,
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
