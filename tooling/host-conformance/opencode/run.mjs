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
//
// The stages live under ./runner/: context and driver, the fixture, install, denials, the golden task,
// review and finalize, and the verdicts. This file runs them in order.

import fs from 'node:fs';
import os from 'node:os';
import { KIT_ENTRY, check, results, sh } from './runner/context.mjs';
import { setup } from './runner/fixtures.mjs';
import { checkHostLoads, runInstall } from './runner/install.mjs';
import { checkDenialRecords, checkDenialState, runDenials } from './runner/deny.mjs';
import { runGoldenA, runGoldenB, runOperator } from './runner/golden.mjs';
import { runGoldenC, runGoldenD } from './runner/review-finalize.mjs';
import { checkKitVerdicts, writeReport } from './runner/verdicts.mjs';

/** Golden task sessions in order: A (spec, plan, clarification gate), the operator, B, C (review), D (finalize). */
async function runGoldenSessions() {
  await runGoldenA();
  runOperator();
  await runGoldenB();
  await runGoldenC();
  await runGoldenD();
}

async function main() {
  check('preflight.opencode', sh('opencode', ['--version'], { cwd: os.tmpdir() }).code === 0);
  check('preflight.kit', fs.existsSync(KIT_ENTRY), KIT_ENTRY);
  setup();

  // 1. Install into the clean workspace (operator), twice; 2. the host loads what was installed.
  const { guardFile, before } = runInstall();
  checkHostLoads();

  // 3. Denied operations through the real host.
  const deny = await runDenials(before);
  checkDenialState(before, guardFile);
  checkDenialRecords(deny);

  // 4. The golden task, sessions A to D.
  await runGoldenSessions();

  // 5. Verdicts read from the kit itself, not from the model.
  checkKitVerdicts();

  const failed = results.filter((r) => !r.ok);
  writeReport(failed);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((err) => {
  process.stderr.write(`conformance runner error: ${err?.stack ?? err}\n`);
  process.exit(2);
});
