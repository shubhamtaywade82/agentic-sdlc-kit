import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { attachRepositoryIdentity, resolveRepositoryIdentity } from './repository-identity.js';
import type { CatalogComponent } from '@agentic-sdlc-kit/contracts';

function git(root: string, args: readonly string[]): void {
  execFileSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    stdio: 'ignore',
  });
}

describe('resolveRepositoryIdentity', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'repo-id-'));
    git(root, ['init', '-q']);
    git(root, ['checkout', '-q', '-b', 'main']);
    await fs.writeFile(path.join(root, 'README.md'), '# hi\n');
    git(root, ['add', 'README.md']);
    git(root, ['commit', '-q', '-m', 'init']);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('captures head sha, tree fingerprint and identity', async () => {
    const result = await resolveRepositoryIdentity(root, 'my-repo');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.id).toBe('my-repo');
    expect(result.value.name).toBe('my-repo');
    expect(result.value.path).toBe(root);
    expect(result.value.headSha).toMatch(/^[0-9a-f]{40}$/);
    expect(result.value.treeFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(result.value.limitations).toEqual([]);
    expect(typeof result.value.capturedAt).toBe('string');
  });

  it('reports a limitation when there is no git repository', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'no-git-'));
    try {
      const result = await resolveRepositoryIdentity(dir, 'nogit');
      expect(result.ok).toBe(false);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('attachRepositoryIdentity', () => {
  it('attaches repository id and revision to a component', () => {
    const component: CatalogComponent = {
      id: 'my-repo/pkg',
      name: 'pkg',
      repository: 'my-repo',
      stacks: ['typescript'],
      entryPoints: [],
      kind: 'package',
    };
    const revision = {
      commitSha: 'a'.repeat(40),
      treeFingerprint: 'sha256:' + 'b'.repeat(64),
      capturedAt: '2026-12-24T00:00:00.000Z',
    };
    const out = attachRepositoryIdentity(component, 'my-repo', revision, 'packages/pkg');
    expect(out.repositoryId).toBe('my-repo');
    expect(out.path).toBe('packages/pkg');
    expect(out.revision).toEqual(revision);
  });
});
