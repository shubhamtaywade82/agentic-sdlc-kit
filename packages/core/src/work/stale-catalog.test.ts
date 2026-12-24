import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { detectCatalogStaleness } from './stale-catalog.js';

function git(root: string, args: readonly string[]): void {
  execFileSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    stdio: 'ignore',
  });
}

describe('detectCatalogStaleness', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'stale-'));
    git(root, ['init', '-q']);
    git(root, ['checkout', '-q', '-b', 'main']);
    await fs.writeFile(path.join(root, 'README.md'), '# hi\n');
    git(root, ['add', 'README.md']);
    git(root, ['commit', '-q', '-m', 'init']);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('reports not stale when recorded matches current', async () => {
    const first = await detectCatalogStaleness({ rootPath: root });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const recorded = { recordedHeadSha: first.value.currentHeadSha, recordedTreeFingerprint: first.value.currentTreeFingerprint };
    const second = await detectCatalogStaleness({ rootPath: root, ...recorded });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.stale).toBe(false);
    expect(second.value.reasons).toEqual([]);
  });

  it('reports stale when HEAD changes', async () => {
    const first = await detectCatalogStaleness({ rootPath: root });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    await fs.writeFile(path.join(root, 'README.md'), '# changed\n');
    git(root, ['add', 'README.md']);
    git(root, ['commit', '-q', '-m', 'second']);
    const second = await detectCatalogStaleness({ rootPath: root, recordedHeadSha: first.value.currentHeadSha, recordedTreeFingerprint: first.value.currentTreeFingerprint });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.stale).toBe(true);
    expect(second.value.reasons).toContain('HEAD commit changed');
  });

  it('reports unbound when no recorded evidence', async () => {
    const r = await detectCatalogStaleness({ rootPath: root });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.stale).toBe(true);
    expect(r.value.reasons).toContain('No recorded revision evidence; catalog is unbound');
  });
});
