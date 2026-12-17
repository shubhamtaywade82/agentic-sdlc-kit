// scripts/docs-currency.test.ts
//
// The docs currency rule (scripts/docs-currency.ts, KIT-022). The failure it exists to catch:
// docs/architecture/ARCHITECTURE.md and docs/workflows/WORKFLOWS.md were relabelled "current as
// of v2.7.1" while their bodies still described release 0.1 (M0 + M1), and they pointed readers at
// a docs/archive/ directory that did not exist. The pure functions are tested with fixtures; the
// last block runs the rule over this repository.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkDocsCurrency,
  commandNamesIn,
  docPathsIn,
  enumValuesIn,
  missingMentions,
  staleMarkersIn,
} from './docs-currency.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('docPathsIn', () => {
  test('finds docs/ paths in prose and in inline code', () => {
    const md = 'See `docs/archive/OLD.md` and docs/adr/ADR-0001.md, then [x](docs/a.md).';
    assert.deepEqual(docPathsIn(md), ['docs/archive/OLD.md', 'docs/adr/ADR-0001.md', 'docs/a.md']);
  });

  test('ignores fenced code, which describes files in a target repository', () => {
    const md = 'Intro\n```\n1. Product → docs/specifications/product/BRIEF.md\n```\nEnd';
    assert.deepEqual(docPathsIn(md), []);
  });

  test('ignores templated paths', () => {
    assert.deepEqual(docPathsIn('Written to `docs/plans/<id>/PLAN.md` and docs/*/x.md'), []);
  });

  test('drops trailing punctuation and section marks', () => {
    assert.deepEqual(docPathsIn('in docs/archive/. Also (docs/x.md), docs/y.md §6.'), [
      'docs/archive',
      'docs/x.md',
      'docs/y.md',
    ]);
  });
});

describe('commandNamesIn', () => {
  test('reads every default command the dispatcher registers', () => {
    const src = [
      "  if (!registry.get('version')) registry.register(versionCommand);",
      "  if (!registry.get('quick-check')) registry.register(quickCheckCommand);",
      "  const help = registry.get('help');",
    ].join('\n');
    assert.deepEqual(commandNamesIn(src), ['version', 'quick-check']);
  });
});

describe('enumValuesIn', () => {
  test('reads the values of a named zod enum', () => {
    const src = "export const WorkflowModeSchema = z.enum(['app', 'feature', 'review']);";
    assert.deepEqual(enumValuesIn(src, 'WorkflowModeSchema'), ['app', 'feature', 'review']);
  });

  test('returns an empty list when the enum is absent', () => {
    assert.deepEqual(enumValuesIn('const x = 1;', 'WorkflowModeSchema'), []);
  });
});

describe('missingMentions', () => {
  test('lists the names the document never mentions in the given form', () => {
    const md = 'Run `kit doctor` and `kit verify`.';
    assert.deepEqual(
      missingMentions(md, ['doctor', 'verify', 'lock'], (n) => `\`kit ${n}\``),
      ['lock'],
    );
  });
});

describe('staleMarkersIn', () => {
  test('flags milestone-era status lines', () => {
    const md = [
      '**M1 surface (minimal):**',
      '**M1 commands (working):**',
      '## 5. Extension points (M18 ready, M1 declared)',
    ].join('\n');
    assert.equal(staleMarkersIn(md).length, 3);
  });

  test('flags a hard-coded CLI version', () => {
    const md = '- `kit --version` — prints `0.1.0` from `package.json`.';
    assert.equal(staleMarkersIn(md).length, 1);
  });

  test('accepts current prose that names milestones as history', () => {
    const md = 'The workflow engine first shipped in M1 (see docs/archive/).';
    assert.deepEqual(staleMarkersIn(md), []);
  });
});

describe('this repository', () => {
  test('ARCHITECTURE.md and WORKFLOWS.md match the code and resolve every docs path', async () => {
    const problems = await checkDocsCurrency(ROOT);
    assert.deepEqual(problems, []);
  });
});
