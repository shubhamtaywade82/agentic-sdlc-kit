// scripts/acceptance/sdlc-dashboard/step.mjs
//
// Advances the fixture run by one step through the built CLI, so a live pane can be
// watched changing: green (writes the marker the check reads, then runs the green
// phase), refactor, or finalize (`kit feature <id> verify`).
//
// Usage: node step.mjs <directory> <green|refactor|finalize>

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { FEATURE, TASK, runKit } from './kit-cli.mjs';

const STEPS = new Set(['green', 'refactor', 'finalize']);

function kitArgs(step) {
  return step === 'finalize' ? ['feature', FEATURE, 'verify'] : ['feature', FEATURE, step, TASK];
}

async function main() {
  const [dir, step] = process.argv.slice(2);
  if (!dir || !STEPS.has(step ?? '')) throw new Error('usage: node step.mjs <directory> <green|refactor|finalize>');
  const root = path.resolve(dir);
  if (step === 'green') await fs.writeFile(path.join(root, '.implemented'), 'implemented\n', 'utf8');
  runKit(root, kitArgs(step));
  console.log(`${step}: ok`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
