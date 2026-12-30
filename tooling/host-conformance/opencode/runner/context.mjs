// tooling/host-conformance/opencode/runner/context.mjs
//
// Paths, the environment the runner gives OpenCode and kit, and the check sink. Every stage reads these;
// nothing here runs a stage.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// This module lives in runner/; the opencode directory (scripted model, entry) is one level up.
export const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const args = process.argv.slice(2);
export const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i === -1 ? dflt : args[i + 1];
};
export const KIT_ENTRY = path.resolve(
  opt('--kit', path.join(HERE, '../../../packages/cli/dist/index.js')),
);
export const OUT = path.resolve(
  opt('--out', fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-conformance-out-'))),
);
export const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-oc-conformance-'));
export const WS = path.join(ROOT, 'workspace');
export const HOME = path.join(ROOT, 'home');
export const BIN = path.join(ROOT, 'bin');
// Inside the workspace (and git-ignored): OpenCode refuses writes outside the project directory headless.
export const SCRATCH = path.join(WS, '.scratch');
export const PORT = 20000 + (process.pid % 20000);
export const FEATURE = 'BUG-001';

fs.mkdirSync(OUT, { recursive: true });
export const results = [];
export const check = (id, ok, detail) => {
  results.push({ id, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ` — ${detail}` : ''}\n`);
};

export const ENV = {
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

export function sh(cmd, argv, { cwd = WS, env = ENV, timeout = 300_000 } = {}) {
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
export const kit = (argv, extraEnv = {}) => sh('kit', argv, { env: { ...ENV, ...extraEnv } });
export const sha = (p) =>
  fs.existsSync(p) ? crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') : null;
export const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
};

export const bash = (command) => ({
  tool: 'bash',
  args: { command: `${command}; echo "EXIT=$?"`, description: 'kit step' },
});
// No KIT_HOST prefix: the guard plugin declares the host for every shell the agent starts, and
// kit.journal-actor-is-opencode fails when the host stops applying that.
export const K = 'kit';
