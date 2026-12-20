// tooling/host-conformance/opencode/runner/review-finalize.mjs
//
// Session C: a separate OpenCode session reviews the change. Session D: finalize through the completion gate.

import path from 'node:path';
import { FEATURE, K, SCRATCH, bash, check } from './context.mjs';
import { runOpenCode } from './driver.mjs';

const FINDINGS_PATH = path.join(SCRATCH, 'findings.json');

const GOLDEN_C_SCRIPT = [
  bash(`${K} review ${FEATURE} start --target uncommitted`),
  bash(`${K} review ${FEATURE} collect`),
  { tool: 'write', args: { filePath: FINDINGS_PATH, content: '[]' } },
  bash(`${K} review ${FEATURE} analyze --findings ${FINDINGS_PATH}`),
  bash(`${K} review ${FEATURE} verify`),
  { text: 'Review recorded.' },
];

const GOLDEN_D_SCRIPT = [
  bash(`${K} feature ${FEATURE} verify`),
  bash(`${K} journal ${FEATURE} --verify`),
  bash(`${K} verify`),
  bash(`${K} next --json`),
  { text: 'Done per kit.' },
];

export async function runGoldenC() {
  const c = await runOpenCode('golden-c-review', GOLDEN_C_SCRIPT, [`Review ${FEATURE}`]);
  check('golden-c.review-passed', /PASSED/.test(c.stepResults[4] ?? ''));
}

export async function runGoldenD() {
  const d = await runOpenCode('golden-d', GOLDEN_D_SCRIPT, ['--command', 'kit-resume', FEATURE]);
  check(
    'golden-d.finalize-passed',
    /EXIT=0/.test(d.stepResults[0] ?? '') && /PASSED/.test(d.stepResults[0] ?? ''),
  );
}
