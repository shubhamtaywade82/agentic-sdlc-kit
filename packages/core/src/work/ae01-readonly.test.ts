import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { findSourceReferences, checkSourceReferences } from './citations.js';
import { diffTreeDigests, recordTreeDigest } from './tree-digest.js';
import { loadFixtureManifest } from './ae01-fixture.js';

function git(root: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    encoding: 'utf8',
  }).trim();
}

describe('AE-01 fixture is runnable', () => {
  let root: string;
  let outside: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae01-harness-'));
    git(root, ['init', '-q']);
    await fs.writeFile(path.join(root, 'auth.ts'), 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    git(root, ['add', '.']);
    git(root, ['commit', '-q', '-m', 'base']);
    outside = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-ae01-harness-outside-'));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('loads and validates the fixture manifest', async () => {
    const result = await loadFixtureManifest();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fixtureId).toBe('AE-01');
    expect(result.value.runnable).toBe(true);
    expect(result.value.assertions).toHaveLength(14);
    expect(result.value.assertions.every((a) => a.state === 'not_run')).toBe(true);
  });

  it('runs the no-change check and passes', async () => {
    const before = await recordTreeDigest(root);
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 2;\n');
    const changed = await recordTreeDigest(root);
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    const editDiff = diffTreeDigests(before.value, changed.value);
    expect(editDiff.changes).toEqual([{ path: 'app.ts', kind: 'changed' }]);
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    const restored = await recordTreeDigest(root);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    const diff = diffTreeDigests(before.value, restored.value);
    expect(diff.changes).toEqual([]);
    expect(diff.headChanged).toBe(false);
  });

  it('runs the citation check on an explanation and passes', async () => {
    const explanation = path.join(outside, 'explanation.md');
    await fs.writeFile(explanation, 'Login is checked in `auth.ts:2` and the entry point is `app.ts:1`.');
    const text = await fs.readFile(explanation, 'utf8');
    const references = findSourceReferences(text);
    const report = await checkSourceReferences(root, references);
    expect(report.checked).toBe(2);
    expect(report.invalid).toEqual([]);
  });

  it('loads the fixture manifest from its repository path', async () => {
    const url = new URL('../../../../fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml', import.meta.url);
    const text = await fs.readFile(url, 'utf8');
    const parsed = parseYaml(text) as { fixtureId: string; version: string };
    expect(parsed.fixtureId).toBe('AE-01');
    expect(parsed.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
