import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  diffTreeDigests,
  recordTreeDigest,
  recordWorkingTreeState,
  type TreeDigest,
} from './tree-digest.js';

function git(root: string, args: readonly string[]): string {
  return execFileSync(
    'git',
    ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args],
    {
      encoding: 'utf8',
    },
  ).trim();
}

async function digest(root: string): Promise<TreeDigest> {
  const res = await recordTreeDigest(root);
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
}

describe('working-tree digest', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tree-digest-'));
    git(root, ['init', '-q']);
    await fs.writeFile(path.join(root, 'app.ts'), 'export const x = 1;\n');
    git(root, ['add', 'app.ts']);
    git(root, ['commit', '-q', '-m', 'base']);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('reports a file edited after the record, including one already modified before it', async () => {
    await fs.appendFile(path.join(root, 'app.ts'), '// local edit\n');
    const before = await digest(root);
    await fs.appendFile(path.join(root, 'app.ts'), '// second edit\n');
    const diff = diffTreeDigests(before, await digest(root));
    expect(diff.changes).toEqual([{ path: 'app.ts', kind: 'changed' }]);
  });

  it('reports no change when nothing changed since the record', async () => {
    const before = await digest(root);
    const diff = diffTreeDigests(before, await digest(root));
    expect(diff).toEqual({ headChanged: false, changes: [] });
  });

  it('lists a file created after the record as added and a file deleted after it as removed', async () => {
    const before = await digest(root);
    await fs.writeFile(path.join(root, 'notes.md'), '# notes\n');
    await fs.rm(path.join(root, 'app.ts'));
    const diff = diffTreeDigests(before, await digest(root));
    expect(diff.changes).toEqual([
      { path: 'app.ts', kind: 'removed' },
      { path: 'notes.md', kind: 'added' },
    ]);
  });

  it('reports a changed HEAD after a commit that changes no file content', async () => {
    const before = await digest(root);
    git(root, ['commit', '-q', '--allow-empty', '-m', 'second']);
    const diff = diffTreeDigests(before, await digest(root));
    expect(diff.headChanged).toBe(true);
    expect(diff.changes).toEqual([]);
  });

  it('covers an untracked file that Git does not ignore', async () => {
    await fs.writeFile(path.join(root, 'notes.md'), '# notes\n');
    const before = await digest(root);
    await fs.appendFile(path.join(root, 'notes.md'), 'more\n');
    const diff = diffTreeDigests(before, await digest(root));
    expect(diff.changes).toEqual([{ path: 'notes.md', kind: 'changed' }]);
  });

  it('ignores a file Git ignores and files under the Kit state directory', async () => {
    await fs.writeFile(path.join(root, '.gitignore'), 'scratch.txt\n');
    await fs.writeFile(path.join(root, 'scratch.txt'), 'one\n');
    const stateDir = path.join(root, '.ai-kit', 'state');
    await fs.mkdir(stateDir, { recursive: true });
    await fs.writeFile(path.join(stateDir, 'record.json'), '{}');
    const before = await digest(root);
    await fs.writeFile(path.join(root, 'scratch.txt'), 'two\n');
    await fs.writeFile(path.join(stateDir, 'record.json'), '{"changed":true}');
    const diff = diffTreeDigests(before, await digest(root));
    expect(diff.changes).toEqual([]);
  });

  it('records the branch, the staged and unstaged diffs and the untracked files', async () => {
    await fs.writeFile(path.join(root, 'lib.ts'), 'export const y = 2;\n');
    git(root, ['add', 'lib.ts']);
    git(root, ['commit', '-q', '-m', 'lib']);
    await fs.appendFile(path.join(root, 'app.ts'), '// staged edit\n');
    git(root, ['add', 'app.ts']);
    await fs.appendFile(path.join(root, 'lib.ts'), '// unstaged edit\n');
    await fs.writeFile(path.join(root, 'notes.md'), '# notes\n');

    const res = await recordWorkingTreeState(root);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.branch).toBe(git(root, ['rev-parse', '--abbrev-ref', 'HEAD']));
    expect(res.value.changes).toEqual([
      { path: 'app.ts', area: 'staged', status: 'M', classification: 'unrelated' },
      { path: 'lib.ts', area: 'unstaged', status: 'M', classification: 'unrelated' },
      { path: 'notes.md', area: 'untracked', status: '?', classification: 'uncertain' },
    ]);
    expect(res.value.diffs.staged).toContain('+// staged edit');
    expect(res.value.diffs.unstaged).toContain('+// unstaged edit');
  });

  it('records no change on a clean tree and HEAD as the branch when detached', async () => {
    const clean = await recordWorkingTreeState(root);
    expect(clean.ok && clean.value.changes).toEqual([]);
    expect(clean.ok && clean.value.diffs).toEqual({ staged: '', unstaged: '' });
    git(root, ['checkout', '-q', '--detach']);
    const detached = await recordWorkingTreeState(root);
    expect(detached.ok && detached.value.branch).toBe('HEAD');
  });

  it('fails closed when Git cannot report the working tree', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tree-digest-plain-'));
    try {
      const res = await recordWorkingTreeState(plain);
      expect(res.ok).toBe(false);
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });

  it('fails closed and records nothing when Git cannot list the files', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tree-digest-plain-'));
    try {
      const res = await recordTreeDigest(plain);
      expect(res.ok).toBe(false);
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });
});
