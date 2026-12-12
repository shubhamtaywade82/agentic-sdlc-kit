// packages/core/src/../../scripts/dup.ci.test.ts
//
// CD-01 / ENF-07 — one CI authority. The standalone vendored ci-agent
// action is THE CI product; the kit must not grow a second one. This
// guard fails when the retired internal duplicate reappears, when a
// workflow points at it, or when the vendored action itself is missing.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('CD-01: one CI authority (ENF-07)', () => {
  test('the retired internal CI agent stays retired', () => {
    assert.equal(
      existsSync(path.join(ROOT, 'tools', 'ci-agent')),
      false,
      'tools/ci-agent was retired by ADR-0048 — the standalone vendored action is the one CI product; do not reintroduce an internal duplicate',
    );
  });

  test('no workflow or manifest references the retired internal agent', () => {
    const workflowDir = path.join(ROOT, '.github', 'workflows');
    for (const file of readdirSync(workflowDir)) {
      if (!file.endsWith('.yml') && !file.endsWith('.yaml')) continue;
      const text = readFileSync(path.join(workflowDir, file), 'utf8');
      assert.equal(
        text.includes('tools/ci-agent'),
        false,
        `${file} still references tools/ci-agent (CD-01): the vendored standalone action is the CI path`,
      );
    }
    const manifest = path.join(ROOT, '.nemesis', 'ci-agent.yml');
    if (existsSync(manifest)) {
      assert.equal(
        readFileSync(manifest, 'utf8').includes('tools/ci-agent'),
        false,
        '.nemesis/ci-agent.yml still references the retired internal agent (CD-01)',
      );
    }
  });

  test('the vendored standalone action remains THE CI path', () => {
    assert.equal(existsSync(path.join(ROOT, '.github', 'actions', 'ci-agent', 'action.yml')), true);
    assert.equal(
      existsSync(path.join(ROOT, '.github', 'actions', 'ci-agent', 'MANIFEST.json')),
      true,
      'the vendored action (with its byte-pinned MANIFEST) is what workflows must run',
    );
  });

  test('no kit package depends on an internal CI agent package', () => {
    const packages = ['packages/contracts', 'packages/core', 'packages/cli', 'packages/testing'];
    for (const pkg of packages) {
      const manifest = path.join(ROOT, pkg, 'package.json');
      if (!existsSync(manifest)) continue;
      const text = readFileSync(manifest, 'utf8');
      assert.equal(
        text.includes('@agentic-sdlc-kit/ci-agent'),
        false,
        `${pkg} must not depend on an internal CI agent (CD-01): CI execution lives in the standalone ci-agent`,
      );
    }
  });
});
