// scripts/acceptance/sdlc-dashboard/make-fixture.mjs
//
// Builds a scratch repository for the live acceptance run, stopped at the clarification
// gate. The kit refuses `feature start` until a person answers the feature's blocking
// questions, so this script neither starts the run nor answers them. The pane then shows
// the repository with no run in progress.
//
// Usage: node make-fixture.mjs <directory>   (needs `pnpm run build` first)

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FEATURE } from './kit-cli.mjs';

const TEMPLATE = fileURLToPath(new URL('./fixture/', import.meta.url));

// The text `serializeProfileYaml` writes for this profile. The kit's profile reader
// takes block YAML only, so JSON will not do here.
function profileYaml() {
  return [
    'schemaVersion: 1',
    'name: dashboard-acceptance',
    'stack:',
    '  - node-typescript',
    'commands:',
    '  test:',
    "    - ['node', 'check.js']",
    '',
  ].join('\n');
}

function git(root, args) {
  execFileSync('git', args, { cwd: root, stdio: 'ignore' });
}

// The check fails until green has written the marker, so red fails and green passes.
async function writeCheck(root) {
  await fs.writeFile(
    path.join(root, 'check.js'),
    [
      'const fs = require("node:fs");',
      'if (!fs.existsSync(".implemented")) {',
      '  console.error("AssertionError: TASK-001 is not implemented yet");',
      '  process.exit(1);',
      '}',
      'process.exit(0);',
      '',
    ].join('\n'),
  );
}

async function writeProfile(root) {
  await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
  await fs.writeFile(path.join(root, '.ai-kit', 'project.yml'), profileYaml());
}

// The specification and plan are committed templates, copied to the paths the kit reads.
async function copyTemplates(root) {
  const specDir = path.join(root, 'docs', 'specifications', 'features', FEATURE);
  const planDir = path.join(root, 'docs', 'plans', FEATURE);
  await fs.mkdir(specDir, { recursive: true });
  await fs.mkdir(planDir, { recursive: true });
  await fs.cp(path.join(TEMPLATE, 'specification'), specDir, { recursive: true });
  await fs.copyFile(path.join(TEMPLATE, 'plan.json'), path.join(planDir, 'plan.json'));
}

async function main() {
  const [dir] = process.argv.slice(2);
  if (!dir) throw new Error('usage: node make-fixture.mjs <directory>');
  const root = path.resolve(dir);
  await fs.rm(root, { recursive: true, force: true });
  await fs.mkdir(root, { recursive: true });
  git(root, ['init', '-q', '-b', 'main']);
  await writeCheck(root);
  await writeProfile(root);
  await copyTemplates(root);
  git(root, ['add', '-A']);
  git(root, ['-c', 'user.name=acceptance', '-c', 'user.email=acceptance@example.invalid', 'commit', '-q', '-m', 'fixture']);
  console.log(`fixture ready, stopped at the clarification gate: ${root}`);
  console.log(`a person answers ${FEATURE}'s questions in a plain terminal: kit elicit ${FEATURE}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
