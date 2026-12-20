// tooling/host-conformance/opencode/runner/install.mjs
//
// Stage 1: install the host into the clean workspace, twice. Stage 2: the host loads what was installed.

import fs from 'node:fs';
import path from 'node:path';
import { WS, check, kit, sh, sha } from './context.mjs';

/** Stage 1: install into the clean workspace (operator), twice: the second install must change nothing. */
export function runInstall() {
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
  return { guardFile, before };
}

/** Stage 2: the host loads what was installed. */
export function checkHostLoads() {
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
}
