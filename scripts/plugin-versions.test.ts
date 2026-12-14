// scripts/plugin-versions.test.ts
//
// The plugin version rule (scripts/plugin-versions.ts). Two failures it exists to catch:
//   1. The three version fields of one plugin disagree (package.json, plugin.json,
//      capabilities.json), as sdlc-guard's did before 193f379.
//   2. A plugin's shipped behaviour changes while its version stays put. Claude Code and the
//      agentic-mods vendored copy key on that version, so an unchanged number lets a stale
//      copy of a safety policy look current (the v2.2.0 hardening of sdlc-guard and
//      secret-guard shipped as 0.9.1, the same number as the copy it replaced).

import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bumpProblems,
  checkPluginVersions,
  compareVersions,
  consistencyProblems,
  isShippedFile,
} from './plugin-versions.js';

describe('compareVersions', () => {
  test('orders by major, minor, then patch, numerically', () => {
    assert.equal(compareVersions('0.10.0', '0.9.1') > 0, true);
    assert.equal(compareVersions('0.9.1', '0.9.1'), 0);
    assert.equal(compareVersions('0.9.0', '0.9.1') < 0, true);
    assert.equal(compareVersions('1.0.0', '0.99.99') > 0, true);
  });

  test('refuses a version that is not plain x.y.z', () => {
    assert.throws(() => compareVersions('latest', '0.9.1'), /not a plain x\.y\.z version/);
    assert.throws(() => compareVersions('0.9', '0.9.1'), /not a plain x\.y\.z version/);
  });
});

describe('isShippedFile', () => {
  test('counts policy, hook, manifest and doc files as shipped', () => {
    for (const rel of [
      'policies/write-guard.ts',
      'hooks/register.ts',
      'hooks/hooks.json',
      '.claude-plugin/capabilities.json',
      'contract.d.ts',
      'README.md',
    ]) {
      assert.equal(isShippedFile(rel), true, rel);
    }
  });

  test('ignores tests, build config and host-generated types', () => {
    for (const rel of [
      'tests/write-guard.test.ts',
      'vitest.config.ts',
      'tsconfig.json',
      'tsconfig.test.json',
      'package.json',
      '.claude-plugin/types/claude-code/index.d.ts',
    ]) {
      assert.equal(isShippedFile(rel), false, rel);
    }
  });
});

describe('consistencyProblems', () => {
  test('passes when all three fields agree', () => {
    const fields = { package: '0.10.0', plugin: '0.10.0', capabilities: '0.10.0' };
    assert.deepEqual(consistencyProblems('sdlc-guard', fields), []);
  });

  test('names the field that disagrees with plugin.json', () => {
    const fields = { package: '0.9.1', plugin: '0.9.1', capabilities: '0.8.0' };
    const problems = consistencyProblems('sdlc-guard', fields);
    assert.equal(problems.length, 1);
    assert.match(
      problems[0] ?? '',
      /sdlc-guard.*capabilities\.json.*0\.8\.0.*plugin\.json.*0\.9\.1/,
    );
  });

  test('treats a missing field as a problem', () => {
    const fields = { package: '0.9.1', plugin: '0.9.1', capabilities: undefined };
    assert.equal(consistencyProblems('sdlc-guard', fields).length, 1);
  });

  test('reports only the missing field when plugin.json has no version', () => {
    const fields = { package: '0.9.1', plugin: undefined, capabilities: '0.9.1' };
    const problems = consistencyProblems('sdlc-guard', fields);
    assert.deepEqual(problems, ['sdlc-guard: .claude-plugin/plugin.json has no "version"']);
  });
});

describe('bumpProblems', () => {
  test('fails when a shipped file changed and the version did not move', () => {
    const problems = bumpProblems('sdlc-guard', ['policies/write-guard.ts'], '0.9.1', '0.9.1');
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? '', /sdlc-guard.*policies\/write-guard\.ts.*0\.9\.1/);
  });

  test('fails when the version went down', () => {
    assert.equal(bumpProblems('sdlc-guard', ['hooks/register.ts'], '0.10.0', '0.9.1').length, 1);
  });

  test('passes when a shipped file changed and the version went up', () => {
    assert.deepEqual(bumpProblems('sdlc-guard', ['hooks/register.ts'], '0.9.1', '0.10.0'), []);
  });

  test('passes when only tests or build config changed', () => {
    const changed = ['tests/write-guard.test.ts', 'tsconfig.test.json', 'vitest.config.ts'];
    assert.deepEqual(bumpProblems('sdlc-guard', changed, '0.9.1', '0.9.1'), []);
  });

  test('passes for a plugin that did not exist at the base', () => {
    assert.deepEqual(bumpProblems('new-guard', ['hooks/register.ts'], undefined, '0.1.0'), []);
  });
});

/** A throwaway git repository with one plugin, for the end-to-end check. */
function fixtureRepo(): { root: string; git: (...args: string[]) => string } {
  const root = mkdtempSync(path.join(tmpdir(), 'plugin-versions-'));
  const git = (...args: string[]): string =>
    execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'fixture');
  git('config', 'commit.gpgsign', 'false');
  return { root, git };
}

function writePlugin(root: string, name: string, version: string, policy: string): void {
  const dir = path.join(root, 'plugins', name);
  mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
  mkdirSync(path.join(dir, 'policies'), { recursive: true });
  const manifest = JSON.stringify({ name, version }, null, 2);
  writeFileSync(path.join(dir, 'package.json'), manifest);
  writeFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), manifest);
  writeFileSync(path.join(dir, '.claude-plugin', 'capabilities.json'), manifest);
  writeFileSync(path.join(dir, 'policies', 'rule.ts'), policy);
}

describe('checkPluginVersions against a git base', () => {
  const { root, git } = fixtureRepo();
  after(() => rmSync(root, { recursive: true, force: true }));
  writePlugin(root, 'guard', '0.9.1', 'export const rule = 1;\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const base = git('rev-parse', 'HEAD');

  test('a policy change without a bump fails, naming the plugin and file', () => {
    writePlugin(root, 'guard', '0.9.1', 'export const rule = 2;\n');
    git('commit', '-q', '-am', 'tighten the rule');
    const problems = checkPluginVersions(root, base);
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? '', /guard.*policies\/rule\.ts/);
  });

  test('the same change with a consistent bump passes', () => {
    writePlugin(root, 'guard', '0.10.0', 'export const rule = 2;\n');
    git('commit', '-q', '-am', 'bump');
    assert.deepEqual(checkPluginVersions(root, base), []);
  });

  test('without a base only consistency is checked', () => {
    assert.deepEqual(checkPluginVersions(root, undefined), []);
  });
});
