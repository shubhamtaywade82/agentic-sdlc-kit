// tooling/host-conformance/agy/run.mjs
//
// Antigravity CLI (agy) host conformance runner, levels 1 and 2 (HOST_CONFORMANCE.md).
//
// What is real: the agy binary (headless `agy --print`), the kit CLI, the files
// `kit host install agy` writes, agy's skill catalog, and agy's MCP client/server connection.
// What is NOT real: the model. A local replay of the Gemini-format gateway (agy-replay.mjs)
// answers with a fixed script, so the run is deterministic and needs no credentials. A pass
// shows that the installed skill is catalogued and readable in a real agy session, that the
// kit MCP server connects and its lazy tool schema and call work, and that a session without
// the install sees neither. It says nothing about how a real model follows the procedure.
// agy installs no kit slash commands and no kit hook guard, so level 3 is not claimed.
//
// usage: node tooling/host-conformance/agy/run.mjs --kit <packages/cli/dist/index.js>
//          [--agy-version <pinned version>] [--out <dir>]
//        requires `agy` on PATH, node >= 22, git.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReplayServer } from './agy-replay.mjs';
import { agyArgs, agyEnv, runAgy } from './agy-session.mjs';
import { BASELINE_SCRIPT, PROMPT, sessionVerdicts, scriptFor } from './verdicts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const KIT_ENTRY = path.resolve(
  opt('--kit', path.join(HERE, '../../../packages/cli/dist/index.js')),
);
const PINNED_VERSION = opt('--agy-version', null);
const OUT = path.resolve(
  opt('--out', path.join(os.tmpdir(), `kit-agy-conformance-out-${process.pid}`)),
);
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-agy-conformance-'));
const WS = path.join(ROOT, 'workspace');
const HOME = path.join(ROOT, 'home');
const BIN = path.join(ROOT, 'bin');
const PLAIN_WS = path.join(ROOT, 'workspace-baseline');
const PLAIN_HOME = path.join(ROOT, 'home-baseline');
const SYSTEM_DIRS = ['/usr/local/bin', '/usr/bin', '/bin'];
const SKILL = (home) => path.join(home, '.gemini/skills/agentic-sdlc-kit/SKILL.md');
const MCP_CONFIGS = (home) => [
  path.join(home, '.gemini/antigravity-cli/mcp_config.json'),
  path.join(home, '.gemini/config/mcp_config.json'),
];
const MCP_SCHEMAS = (home) => path.join(home, '.gemini/antigravity-cli/mcp/kit');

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
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function setupWorkspace() {
  for (const dir of [OUT, WS, HOME, BIN, PLAIN_WS, PLAIN_HOME])
    fs.mkdirSync(dir, { recursive: true });
  const shim = `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(KIT_ENTRY)} "$@"\n`;
  fs.writeFileSync(path.join(BIN, 'kit'), shim, { mode: 0o755 });
  for (const home of [HOME, PLAIN_HOME])
    fs.mkdirSync(path.join(home, '.gemini'), { recursive: true });
  for (const dir of [WS, PLAIN_WS]) {
    const pkg = { name: 'conformance-fixture', private: true, scripts: { test: 'node --test' } };
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
    sh('git', ['init', '-q', '-b', 'main'], dir);
  }
}

function preflight() {
  const agyBin =
    (process.env.PATH ?? '')
      .split(path.delimiter)
      .map((dir) => path.join(dir, 'agy'))
      .find((file) => fs.existsSync(file)) ?? null;
  const version = agyBin
    ? sh(agyBin, ['--version'], os.tmpdir(), { ...process.env }).stdout.trim()
    : '';
  const parsed = /(\d+\.\d+\.\d+)/.exec(version)?.[1] ?? '';
  check('preflight.agy', parsed !== '', version || 'agy is not on PATH');
  if (PINNED_VERSION)
    check('preflight.agy-pin', parsed === PINNED_VERSION, `pin ${PINNED_VERSION}`);
  check('preflight.kit', fs.existsSync(KIT_ENTRY), KIT_ENTRY);
  return { agyBin, version: parsed };
}

/** Installs through the default (user) scope twice: the second run must change nothing. */
function runInstall() {
  check('install.init', kit(['init']).code === 0);
  const first = kit(['host', 'install', 'agy']);
  check('install.first', first.code === 0 && !/refused/.test(first.out), lastLine(first.stdout));
  const skill = fs.existsSync(SKILL(HOME)) ? fs.readFileSync(SKILL(HOME), 'utf8') : '';
  check(
    'install.skill',
    skill.includes('KIT_HOST=agy') &&
      skill.includes('All code changes go through the agentic-sdlc-kit'),
    SKILL(HOME),
  );
  for (const file of MCP_CONFIGS(HOME)) {
    const settings = fs.existsSync(file) ? readJson(file) : {};
    const entry = settings.mcpServers?.kit;
    check(
      `install.mcp-config:${path.basename(path.dirname(file))}`,
      entry?.command === path.join(BIN, 'kit') && entry?.args?.includes('mcp'),
      JSON.stringify(entry ?? null).slice(0, 160),
    );
  }
  const before = [SKILL(HOME), ...MCP_CONFIGS(HOME)].map((file) => fs.readFileSync(file, 'utf8'));
  const second = kit(['host', 'install', 'agy']);
  const after = [SKILL(HOME), ...MCP_CONFIGS(HOME)].map((file) => fs.readFileSync(file, 'utf8'));
  check(
    'install.idempotent',
    second.code === 0 &&
      !/created|updated|refused/.test(second.stdout) &&
      before.every((body, index) => body === after[index]),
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

async function runSession({ agyBin, cwd, home, label, script, fileName }) {
  const logPath = path.join(OUT, fileName);
  const server = createReplayServer({ script, logPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const env = agyEnv({
    home,
    pathDirs: [BIN, path.dirname(process.execPath), path.dirname(agyBin), ...SYSTEM_DIRS],
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  });
  const session = await runAgy(agyBin, agyArgs({ prompt: PROMPT }), { cwd, env });
  await new Promise((resolve) => server.close(resolve));
  fs.writeFileSync(path.join(OUT, `session-${label}.stdout.txt`), session.stdout);
  fs.writeFileSync(path.join(OUT, `session-${label}.stderr.txt`), session.stderr);
  if (session.code !== 0)
    process.stdout.write(`agy ${label} stderr (tail):\n${session.stderr.slice(-2000)}\n`);
  return { ...session, entries: readLog(logPath) };
}

function finish(agyVersion) {
  const failed = results.filter((r) => !r.ok);
  const report = {
    schema: 'kit-host-conformance/1',
    host: 'agy',
    levels: [1, 2],
    agyVersion,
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
  const { agyBin, version } = preflight();
  if (results.some((r) => !r.ok)) return finish(version);
  runInstall();
  const script = scriptFor(SKILL(HOME));
  const installed = await runSession({
    agyBin,
    cwd: WS,
    home: HOME,
    label: 'installed',
    script,
    fileName: 'installed.replay.jsonl',
  });
  for (const v of sessionVerdicts({ ...installed, baseline: false })) check(v.id, v.ok, v.detail);
  check(
    'host.kit-mcp-schema',
    fs.existsSync(path.join(MCP_SCHEMAS(HOME), 'kit_work_route.json')),
    MCP_SCHEMAS(HOME),
  );
  const baseline = await runSession({
    agyBin,
    cwd: PLAIN_WS,
    home: PLAIN_HOME,
    label: 'baseline',
    script: BASELINE_SCRIPT,
    fileName: 'baseline.replay.jsonl',
  });
  for (const v of sessionVerdicts({ ...baseline, baseline: true })) check(v.id, v.ok, v.detail);
  check(
    'baseline.no-kit-mcp-schema',
    !fs.existsSync(MCP_SCHEMAS(PLAIN_HOME)),
    MCP_SCHEMAS(PLAIN_HOME),
  );
  return finish(version);
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`conformance runner error: ${err?.stack ?? err}\n`);
    process.exit(2);
  },
);
