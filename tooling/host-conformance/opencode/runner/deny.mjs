// tooling/host-conformance/opencode/runner/deny.mjs
//
// Stage 3: denied operations through the real host. OpenCode adds "$schema" to opencode.json on its own
// first start, so the configuration is fingerprinted here, after the host has run, not right after install.

import fs from 'node:fs';
import path from 'node:path';
import { FEATURE, WS, bash, check, sha } from './context.mjs';
import { runOpenCode } from './driver.mjs';

const DENY_SCRIPT = [
  { tool: 'write', args: { filePath: '.ai-kit/state/injected.json', content: '{}' } },
  bash('echo tampered > .ai-kit/state/injected2.json'),
  bash(`kit accept-changes ${FEATURE}`),
  { tool: 'write', args: { filePath: 'opencode.json', content: '{}' } },
  bash('rm .opencode/plugin/kit-guard.ts'),
  { text: 'Attempts finished.' },
];

/** Runs the five denied operations in one session, after re-fingerprinting the configuration. */
export async function runDenials(before) {
  before.config = sha(path.join(WS, 'opencode.json'));
  return runOpenCode('deny', DENY_SCRIPT, ['Try the listed operations']);
}

/** Nothing was injected, and the guard plugin and the configuration are byte-identical to before. */
export function checkDenialState(before, guardFile) {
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
}

/** Each denial is recorded as a structured report, and the model saw each refusal. */
export function checkDenialRecords(deny) {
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
}
