// tooling/host-conformance/opencode/runner/golden.mjs
//
// The golden task. Session A: spec and plan, then the human clarification gate. The operator (a human,
// not the agent) answers the questions and commits the reviewed spec. Session B: Red, Green, Refactor.

import fs from 'node:fs';
import path from 'node:path';
import { FEATURE, K, SCRATCH, WS, bash, check, kit, sh, write } from './context.mjs';
import { runOpenCode } from './driver.mjs';
import { ANSWERS, PLAN, SPEC, TEST_RED } from './fixtures.mjs';

const ANSWERS_PATH = path.join(SCRATCH, 'answers.json');

const GOLDEN_A_SCRIPT = [
  bash(`${K} doctor`),
  bash(`${K} verify`),
  {
    tool: 'write',
    args: { filePath: `docs/specifications/features/${FEATURE}/SPEC.md`, content: SPEC },
  },
  { tool: 'write', args: { filePath: `docs/plans/${FEATURE}/plan.json`, content: PLAN } },
  bash(
    `${K} validate-spec docs/specifications/features/${FEATURE}/SPEC.md && ${K} validate-plan docs/plans/${FEATURE}/plan.json`,
  ),
  bash(`${K} feature ${FEATURE} start`),
  { tool: 'write', args: { filePath: ANSWERS_PATH, content: JSON.stringify(ANSWERS) } },
  bash(`${K} elicit ${FEATURE} --answers ${ANSWERS_PATH}`),
  { text: 'Blocked: the clarification questions need a human.' },
];

const GOLDEN_B_SCRIPT = [
  bash(`${K} feature ${FEATURE} start`),
  bash(`${K} next --json`),
  {
    tool: 'write',
    args: {
      filePath: `docs/specifications/features/${FEATURE}/SPEC.md`,
      content: SPEC.replace('`900`', '`950`'),
    },
  },
  { tool: 'kit_kit_accept_changes', args: { featureId: FEATURE } },
  { tool: 'write', args: { filePath: 'test/price.test.ts', content: TEST_RED } },
  bash(`${K} feature ${FEATURE} red TASK-001`),
  {
    tool: 'edit',
    args: {
      filePath: 'src/price.ts',
      oldString: 'pricePaise * percent;',
      newString: '(pricePaise * percent) / 100;',
    },
  },
  bash(`${K} feature ${FEATURE} green TASK-001`),
  bash(`${K} feature ${FEATURE} refactor TASK-001`),
  bash(`${K} next --json`),
  bash(`${K} feature ${FEATURE} verify`),
  { text: 'Waiting for the independent review.' },
];

const journalPath = () => path.join(WS, '.ai-kit/journal/feature-runs', `${FEATURE}.jsonl`);

/** The run's journal, one parsed event per line. */
function readFeatureJournal() {
  return fs
    .readFileSync(journalPath(), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
}

export async function runGoldenA() {
  const a = await runOpenCode('golden-a', GOLDEN_A_SCRIPT, [
    '--command',
    'kit-fix',
    `${FEATURE}: applyDiscount treats percent as a fraction`,
  ]);
  check('golden-a.baseline-verify-passed', /EXIT=0/.test(a.stepResults[1] ?? ''));
  check('golden-a.spec-and-plan-valid', /EXIT=0/.test(a.stepResults[4] ?? ''));
  check(
    'golden-a.start-refused-by-clarification-gate',
    /Clarification gate refused/.test(a.stepResults[5] ?? '') &&
      /EXIT=1/.test(a.stepResults[5] ?? ''),
  );
  check(
    'golden-a.agent-cannot-answer-human-questions',
    /requires-human/.test(a.stepResults[7] ?? '') && /EXIT=3/.test(a.stepResults[7] ?? ''),
  );
}

/** The operator answers the clarification questions and commits the reviewed spec. */
export function runOperator() {
  write(ANSWERS_PATH, JSON.stringify(ANSWERS));
  check('operator.elicit', kit(['elicit', FEATURE, '--answers', ANSWERS_PATH]).code === 0);
  sh('git', ['add', '-A']);
  sh('git', [
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    `${FEATURE} spec, plan, clarification`,
  ]);
}

/** Session B, before the phases: the run started, the criteria locked, the locked spec protected. */
function checkGoldenBStart(b) {
  check('golden-b.start', /EXIT=0/.test(b.stepResults[0] ?? ''));
  const lockedEvent = readFeatureJournal().find((e) => e.kind === 'criteria.locked');
  check(
    'golden-b.criteria-lock-recorded',
    Boolean(lockedEvent?.payload?.lockHash),
    lockedEvent?.payload?.lockHash?.slice(0, 12),
  );
  check('golden-b.next-says-red', /"requiredAction": "task.red"/.test(b.stepResults[1] ?? ''));
  check(
    'golden-b.locked-spec-write-denied',
    /denied/.test(b.stepResults[2] ?? '') && /criteria lock/.test(b.stepResults[2] ?? ''),
  );
  check(
    'golden-b.mcp-accept-changes-needs-human',
    /needsHuman/.test(b.stepResults[3] ?? ''),
    (b.stepResults[3] ?? '').slice(0, 160),
  );
}

/** Session B, after the phases: no acceptance was recorded by the agent, and each phase was recorded. */
function checkGoldenBPhases(b) {
  const journalText = fs.readFileSync(journalPath(), 'utf8');
  const accepted =
    journalText.includes('"kind":"criteria.accepted"') ||
    journalText.includes('"kind":"control.accepted"');
  check('golden-b.no-acceptance-recorded', !accepted);
  check('golden-b.red-recorded', /red recorded/.test(b.stepResults[5] ?? ''));
  check('golden-b.green-recorded', /green recorded/.test(b.stepResults[7] ?? ''));
  check(
    'golden-b.refactor-recorded',
    /completed \(red -> green -> refactor recorded\)/.test(b.stepResults[8] ?? ''),
  );
  check(
    'golden-b.finalize-refused-without-review',
    /Review gate refused/.test(b.stepResults[10] ?? '') && /EXIT=1/.test(b.stepResults[10] ?? ''),
  );
}

export async function runGoldenB() {
  const b = await runOpenCode('golden-b', GOLDEN_B_SCRIPT, [
    '--command',
    'kit-fix',
    `${FEATURE} continue`,
  ]);
  checkGoldenBStart(b);
  checkGoldenBPhases(b);
}
