// tooling/host-conformance/opencode/runner/verdicts.mjs
//
// Stage 5: verdicts read from the kit itself, not from the model. Then the report, written beside the
// run's output.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FEATURE, OUT, WS, check, kit, results, sh } from './context.mjs';
import { SPEC } from './fixtures.mjs';

function checkRunCompleted() {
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
}

function checkJournalEvidence() {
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
}

function checkFixtureState() {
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
}

export function checkKitVerdicts() {
  checkRunCompleted();
  checkJournalEvidence();
  checkFixtureState();
}

/** Writes report.json beside the run's output and prints the summary line. */
export function writeReport(failed) {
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
}
