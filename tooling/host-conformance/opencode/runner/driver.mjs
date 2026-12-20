// tooling/host-conformance/opencode/runner/driver.mjs
//
// Runs one OpenCode session against the scripted model, then reads the verdicts the stage needs
// (step results, the workspace-escape check, the turn count) from the replay log.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { HERE, OUT, PORT, ROOT, SCRATCH, WS, check, sh } from './context.mjs';

async function startReplayStub(scriptPath, logPath) {
  const stub = spawn(
    process.execPath,
    [path.join(HERE, 'scripted-model.mjs'), scriptPath, String(PORT), logPath],
    { stdio: 'ignore' },
  );
  await new Promise((r) => setTimeout(r, 500));
  return stub;
}

/** OpenCode must not resolve any path outside the workspace or its scratch directory. */
function checkWorkspaceEscapes(label, out) {
  const outside = /resolved path .*resolved=(\S+)/g;
  for (const m of out.matchAll(outside)) {
    if (!m[1].startsWith(ROOT) && !m[1].startsWith(SCRATCH))
      check(`${label}.stays-in-workspace`, false, m[1]);
  }
}

function readTurns(logPath) {
  return fs.existsSync(logPath)
    ? fs
        .readFileSync(logPath, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
        .filter((e) => e.kind === 'turn')
    : [];
}

export async function runOpenCode(label, script, opencodeArgs) {
  const scriptPath = path.join(OUT, `${label}.script.json`);
  const logPath = path.join(OUT, `${label}.model.jsonl`);
  fs.writeFileSync(scriptPath, JSON.stringify(script, null, 2));
  fs.rmSync(logPath, { force: true });
  const stub = await startReplayStub(scriptPath, logPath);
  const run = sh(
    'opencode',
    ['run', '--dir', WS, ...opencodeArgs, '--print-logs', '--log-level', 'INFO'],
    { timeout: 600_000 },
  );
  stub.kill();
  fs.writeFileSync(path.join(OUT, `${label}.opencode.log`), run.out);
  checkWorkspaceEscapes(label, run.out);
  const turns = readTurns(logPath);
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
