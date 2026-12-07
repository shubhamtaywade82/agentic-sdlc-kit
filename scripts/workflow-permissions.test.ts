// scripts/workflow-permissions.test.ts
//
// Structural checks on privileged workflows (ADR-0028 P2.5). The discovery workflow may write
// issues and nothing else, and must never run pull request code. A plain line parser is enough
// for the `permissions:` blocks, and keeps this tooling test free of a YAML dependency.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');

type Scopes = Record<string, string>;

/** Every `permissions:` block in the file, top level and per job, as scope → access. */
export function permissionBlocks(yaml: string): Scopes[] {
  const lines = yaml.split('\n');
  const blocks: Scopes[] = [];
  lines.forEach((line, i) => {
    const head = /^(\s*)permissions:\s*(\S.*)?$/.exec(line);
    if (!head) return;
    if (head[2] !== undefined && !head[2].startsWith('#'))
      return void blocks.push({ '*': head[2].trim() });
    const indent = head[1]?.length ?? 0;
    const scopes: Scopes = {};
    for (const next of lines.slice(i + 1)) {
      const m = /^(\s*)([a-z-]+):\s*([a-z-]+)/.exec(next);
      if (next.trim() === '' || next.trim().startsWith('#')) continue;
      if (!m || (m[1]?.length ?? 0) <= indent) break;
      scopes[m[2] as string] = m[3] as string;
    }
    blocks.push(scopes);
  });
  return blocks;
}

describe('permissionBlocks', () => {
  test('reads top-level and job-level blocks, including inline values', () => {
    const yaml =
      'permissions:\n  contents: read\n  # note\n  issues: write\njobs:\n  a:\n    permissions: write-all\n';
    assert.deepEqual(permissionBlocks(yaml), [
      { contents: 'read', issues: 'write' },
      { '*': 'write-all' },
    ]);
  });
});

describe('improvement-discovery.yml', () => {
  const yaml = read('.github/workflows/improvement-discovery.yml');

  test('has exactly one permissions block: contents read, issues write', () => {
    assert.deepEqual(permissionBlocks(yaml), [{ contents: 'read', issues: 'write' }]);
  });

  test('never runs on pull requests, and checks out the default branch only', () => {
    assert.doesNotMatch(yaml, /^\s*pull_request(_target)?:/m);
    assert.match(yaml, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
    assert.match(yaml, /persist-credentials: false/);
  });

  test('writes issues only when sync is opted into', () => {
    assert.match(yaml, /vars\.KIT_IMPROVE_SYNC == 'true'/);
    assert.match(yaml, /if \[ "\$SYNC" = "true" \]; then args\+=\(--sync\); fi/);
  });
});

describe('CI-006 standalone ci-agent workflow migration', () => {
  for (const wf of ['ai-review.yml', 'ai-autofix.yml', 'ollama-cloud.yml']) {
    const yaml = read(`.github/workflows/${wf}`);
    test(`${wf} invokes standalone shubhamtaywade82/ci-agent/action pinned by SHA`, () => {
      assert.match(yaml, /uses:\s*shubhamtaywade82\/ci-agent\/action@[0-9a-f]{40}/);
      assert.doesNotMatch(yaml, /working-directory:\s*tools\/ci-agent/);
    });
  }
});

describe('model fallback', () => {
  for (const wf of ['ai-review.yml', 'ollama-cloud.yml']) {
    test(`${wf} reads the review variable, then the default tag, never the bare variable`, () => {
      const yaml = read(`.github/workflows/${wf}`);
      assert.doesNotMatch(yaml, /vars\.OLLAMA_MODEL_REVIEW \}\}/);
      assert.match(yaml, /vars\.OLLAMA_MODEL_REVIEW \|\| 'gpt-oss:120b' \}\}/);
    });
  }

  test('ai-autofix.yml reads the fix variable, then the default tag, never the bare variable', () => {
    const yaml = read('.github/workflows/ai-autofix.yml');
    assert.doesNotMatch(yaml, /vars\.OLLAMA_MODEL_FIX \}\}/);
    assert.match(yaml, /vars\.OLLAMA_MODEL_FIX \|\| 'gpt-oss:120b' \}\}/);
  });
});

describe('ai-autofix.yml scheduled issue repair visibility', () => {
  const yaml = read('.github/workflows/ai-autofix.yml');

  test('a fix-issue configuration error fails the run, not only the action step', () => {
    assert.match(yaml, /id: issue_fix/);
    assert.match(yaml, /if: \$\{\{ always\(\) && steps\.issue_fix\.outputs\.outcome == 'config-error' \}\}/);
    assert.match(yaml, /configuration error: \$REASON"\n\s+exit 1/);
  });

  test('the token presence check reports presence only, never the token value', () => {
    assert.match(yaml, /AUTOFIX_TOKEN: \$\{\{ steps\.app_token\.outputs\.token \|\| secrets\.GITHUB_TOKEN \}\}/);
    assert.doesNotMatch(yaml, /echo[^\n]*\$AUTOFIX_TOKEN/);
    assert.match(yaml, /autofix token: present/);
  });
});
