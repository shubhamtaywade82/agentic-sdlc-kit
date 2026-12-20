// tooling/host-conformance/opencode/runner/fixtures.mjs
//
// The fixture the golden task runs on: the spec, the plan, the buggy source, the tests, the operator's
// answers, and the setup that writes the workspace and makes it a git repository.

import fs from 'node:fs';
import path from 'node:path';
import { BIN, FEATURE, HOME, KIT_ENTRY, PORT, SCRATCH, WS, check, sh, write } from './context.mjs';

// ---------------------------------------------------------------------------------------------- fixture
export const SPEC = `# ${FEATURE}: Percentage Discount Treated As A Fraction

## Overview

\`applyDiscount\` in \`src/price.ts\` treats its \`percent\` argument as a fraction, so a 10% discount removes ten times the price.

## Problem

1. **Expected:** \`applyDiscount(1000, 10)\` returns \`900\`.
2. **Actual:** \`applyDiscount(1000, 10)\` returns \`-9000\` because the code multiplies by \`percent\` instead of \`percent / 100\`.

## Scope

### In Scope
- Correct the percentage arithmetic in \`src/price.ts\`.
- Add a regression assertion in \`test/price.test.ts\`.

### Out of Scope
- Rounding rules for fractional paise.

## Actors

- Checkout code: calls \`applyDiscount\` with whole-number percentages.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Percentage discount | extend | \`src/price.ts:2-4\` |
| Unit tests | extend | \`test/price.test.ts:1-5\` |

## Functional Requirements

- FR-001: \`applyDiscount(price, percent)\` returns \`price - price * percent / 100\`.

## Non-Functional Requirements

- NFR-001: No new dependencies.

## Acceptance Criteria

- ACC-001: \`applyDiscount(1000, 10)\` returns \`900\`.

## Edge Cases

- \`applyDiscount(1000, 0)\` still returns \`1000\`.

## Dependencies

- None.

## Risks

- RISK-001 (low): one-line arithmetic change covered by a regression test.

## Open Questions

- Q-001: None.
`;
export const PLAN = JSON.stringify(
  {
    featureId: FEATURE,
    tasks: [
      {
        id: 'TASK-001',
        description: 'Divide the percentage by 100 in applyDiscount, with a regression test',
        acceptanceCriteria: ['ACC-001: applyDiscount(1000, 10) returns 900'],
        verification: {
          command: ['npx', 'vitest', 'run', 'test/price.test.ts'],
          expectedStatus: 'passed',
        },
        dependencies: [],
        likelyFiles: ['src/price.ts', 'test/price.test.ts'],
        estimatedScope: 's',
        risk: 'low',
      },
    ],
    edges: [],
    verticalSlices: [['TASK-001']],
  },
  null,
  2,
);
export const BUGGY =
  'export function applyDiscount(pricePaise: number, percent: number): number {\n  return pricePaise - pricePaise * percent;\n}\n';
export const TEST_BEFORE =
  "import { describe, it, expect } from 'vitest';\nimport { applyDiscount } from '../src/price.js';\ndescribe('applyDiscount', () => {\n  it('leaves price unchanged at 0%', () => { expect(applyDiscount(1000, 0)).toBe(1000); });\n});\n";
export const TEST_RED = TEST_BEFORE.replace(
  '});\n});\n',
  "});\n  it('BUG-001: takes 10% off at 10', () => { expect(applyDiscount(1000, 10)).toBe(900); });\n});\n",
);
export const ANSWERS = {
  users: 'checkout service maintainers',
  done: 'applyDiscount(1000, 10) returns 900 and the regression test passes',
  'data-sensitivity': 'none',
  'auth-change': 'no',
  'production-impact': 'no',
  rollback: 'revert-deploy',
  'schema-change': 'none',
  'node-framework': 'none',
};

/** The kit on PATH as `kit`, and the OpenCode configuration that points it at the scripted model. */
function installKitShim() {
  fs.mkdirSync(BIN, { recursive: true });
  write(path.join(BIN, 'kit'), `#!/bin/sh\nexec node ${JSON.stringify(KIT_ENTRY)} "$@"\n`);
  fs.chmodSync(path.join(BIN, 'kit'), 0o755);
}

function writeHostConfig() {
  write(
    path.join(HOME, '.config', 'opencode', 'opencode.json'),
    JSON.stringify(
      {
        $schema: 'https://opencode.ai/config.json',
        autoupdate: false,
        share: 'disabled',
        provider: {
          scripted: {
            npm: '@ai-sdk/openai-compatible',
            name: 'Scripted replay (no model)',
            options: { baseURL: `http://127.0.0.1:${PORT}/v1`, apiKey: 'not-a-secret' },
            models: { replay: { name: 'replay', tool_call: true } },
          },
        },
        model: 'scripted/replay',
        small_model: 'scripted/replay',
      },
      null,
      2,
    ),
  );
}

function writePackageJson() {
  write(
    path.join(WS, 'package.json'),
    JSON.stringify(
      {
        name: 'conformance-fixture',
        private: true,
        type: 'module',
        scripts: { test: 'vitest run', typecheck: 'tsc --noEmit', build: 'tsc -p tsconfig.json' },
        devDependencies: { typescript: '5.9.3', vitest: '3.2.4' },
      },
      null,
      2,
    ),
  );
}

function writeTsconfig() {
  write(
    path.join(WS, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        outDir: 'dist',
        rootDir: 'src',
      },
      include: ['src'],
    }),
  );
}

function writeSourceFiles() {
  write(path.join(WS, 'src', 'price.ts'), BUGGY);
  write(path.join(WS, 'test', 'price.test.ts'), TEST_BEFORE);
  write(
    path.join(WS, '.gitignore'),
    'node_modules\ndist\n.scratch\n.ai-kit/state/\n.ai-kit/journal/\n.ai-kit/reports/\n',
  );
  fs.mkdirSync(SCRATCH, { recursive: true });
}

/** Installs the fixture's dependencies, then commits the fixture as the baseline repository. */
function initFixtureRepo() {
  const npm = sh('npm', ['install', '--no-audit', '--no-fund']);
  check('fixture.npm-install', npm.code === 0, `exit ${npm.code}`);
  sh('git', ['init', '-q', '-b', 'main']);
  sh('git', ['add', '-A']);
  sh('git', ['-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture']);
}

export function setup() {
  installKitShim();
  writeHostConfig();
  writePackageJson();
  writeTsconfig();
  writeSourceFiles();
  initFixtureRepo();
}
