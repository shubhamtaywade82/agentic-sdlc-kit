import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codeStateFingerprint } from './completion-verdict.js';
import {
  changedWorkingTreePaths,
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

function linkHash(target: string, body = ''): string {
  const bytes = Buffer.concat([Buffer.from('link\0'), Buffer.from(target), Buffer.from('\0'), Buffer.from(body)]);
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

interface GoldenTree {
  readonly entries: readonly { path: string; content?: string; link?: string; excluded?: string }[];
  readonly expectedLines: readonly string[];
  readonly expectedCodeStateHash: string;
}
const GOLDEN_TREE = new URL(
  '../../test-fixtures/code-state-hash.cross-repo-contract.json',
  import.meta.url,
);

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

  it('ignores the impact snapshot Kit writes after verification, and nothing else under .ai-kit/runs', async () => {
    const snapshots = path.join(root, '.ai-kit', 'runs', 'F-1', 'code-intelligence');
    await fs.mkdir(snapshots, { recursive: true });
    const before = await digest(root);
    await fs.writeFile(path.join(snapshots, 'impact-analysis.json'), '{}');
    expect(diffTreeDigests(before, await digest(root)).changes).toEqual([]);
    expect(await changedWorkingTreePaths(root)).toEqual({ ok: true, value: [] });

    await fs.writeFile(path.join(snapshots, 'impl.cjs'), 'work');
    const hidden = '.ai-kit/runs/F-1/code-intelligence/impl.cjs';
    expect(Object.keys((await digest(root)).files)).toContain(hidden);
    expect(await changedWorkingTreePaths(root)).toEqual({ ok: true, value: [hidden] });
  });

  it.skipIf(process.platform === 'win32')('hashes a symlink as a link: its target text, plus the bytes of a regular-file target', async () => {
    const outside = path.join(root, '..', `${path.basename(root)}-outside`);
    await fs.writeFile(outside, 'one');
    await fs.mkdir(path.join(root, 'src'));
    execFileSync('mkfifo', [path.join(root, 'fifo')]);
    const links = { dir: 'src', dangling: 'nowhere', pipe: 'fifo', out: outside };
    for (const [name, target] of Object.entries(links)) await fs.symlink(target, path.join(root, name));
    const before = await digest(root);
    for (const name of ['dir', 'dangling', 'pipe'] as const) {
      expect(before.files[name]).toBe(linkHash(links[name]));
    }
    expect(before.files['out']).toBe(linkHash(outside, 'one'));
    await fs.writeFile(outside, 'two');
    await fs.rm(path.join(root, 'dir'));
    await fs.symlink('elsewhere', path.join(root, 'dir'));
    const { changes } = diffTreeDigests(before, await digest(root));
    await fs.rm(outside);
    expect(changes).toEqual([
      { path: 'dir', kind: 'changed' },
      { path: 'out', kind: 'changed' },
    ]);
  });

  it.skipIf(process.platform === 'win32')('tells a symlink from a regular file holding its target text', async () => {
    await fs.writeFile(path.join(root, 'app.ts'), 'elsewhere');
    const before = await digest(root);
    await fs.rm(path.join(root, 'app.ts'));
    await fs.symlink('elsewhere', path.join(root, 'app.ts'));
    expect(diffTreeDigests(before, await digest(root)).changes).toEqual([{ path: 'app.ts', kind: 'changed' }]);
  });

  // Nexum computes this hash with its own code: a change here breaks every gate until it changes too.
  it.skipIf(process.platform === 'win32')('matches the golden tree shared with other repositories', async () => {
    const golden = JSON.parse(await fs.readFile(GOLDEN_TREE, 'utf8')) as GoldenTree;
    git(root, ['rm', '-q', 'app.ts']);
    for (const entry of golden.entries) {
      const file = path.join(root, entry.path);
      await fs.mkdir(path.dirname(file), { recursive: true });
      if (entry.link === undefined) await fs.writeFile(file, entry.content ?? '');
      else await fs.symlink(entry.link, file);
    }
    git(root, ['add', '-A']);
    for (const entry of golden.entries) {
      if (entry.excluded === 'deleted') await fs.rm(path.join(root, entry.path));
    }
    const { files } = await digest(root);
    const lines = Object.entries(files).map(([file, hash]) => `${file}:${hash.replace('sha256:', '')}`);
    expect(lines.sort()).toEqual(golden.expectedLines);
    expect(await codeStateFingerprint(root)).toEqual({ ok: true, value: golden.expectedCodeStateHash });
  });

  it('reports a tracked file whose directory became a file as deleted, not unreadable', async () => {
    await fs.mkdir(path.join(root, 'd'));
    await fs.writeFile(path.join(root, 'd', 'a.ts'), 'a');
    git(root, ['add', 'd/a.ts']);
    git(root, ['commit', '-q', '-m', 'd']);
    await fs.rm(path.join(root, 'd'), { recursive: true });
    await fs.writeFile(path.join(root, 'd'), 'now a file');
    expect((await digest(root)).files['d/a.ts']).toBeUndefined();
    expect(await codeStateFingerprint(root)).toMatchObject({ ok: true });
  });

  it.skipIf(process.platform === 'win32')('never opens a FIFO that replaced a tracked file', async () => {
    await fs.rm(path.join(root, 'app.ts'));
    execFileSync('mkfifo', [path.join(root, 'app.ts')]);
    expect((await digest(root)).files).toEqual({ 'app.ts': 'unreadable:not a regular file' });
  });

  it('reports a submodule as unreadable, because its index entry says nothing about edits inside it', async () => {
    await fs.mkdir(path.join(root, 'vendor'));
    const sha = git(root, ['rev-parse', 'HEAD']);
    git(root, ['update-index', '--add', '--cacheinfo', `160000,${sha},vendor`]);
    expect((await digest(root)).files['vendor']).toMatch(/^unreadable:.*submodule/);
    expect(await codeStateFingerprint(root)).toMatchObject({
      ok: false,
      error: { message: expect.stringMatching(/vendor.*submodule/) },
    });
  });

  it('counts files named like Object.prototype members', async () => {
    const before = await digest(root);
    for (const name of ['__proto__', 'toString']) await fs.writeFile(path.join(root, name), 'work');
    const after = await digest(root);
    const both = (kind: string) => ['__proto__', 'toString'].map((name) => ({ path: name, kind }));
    expect(Object.keys(after.files)).toEqual(['__proto__', 'app.ts', 'toString']);
    expect(diffTreeDigests(before, after).changes).toEqual(both('added'));
    expect(diffTreeDigests(after, before).changes).toEqual(both('removed'));
  });

  // Unrefused, the one name below would spell the two digest lines of a tree holding a.ts and b.ts.
  it.skipIf(process.platform === 'win32')('reports a name with a newline as unreadable', async () => {
    const name = `a.ts:${'0'.repeat(64)}\nb.ts`;
    await fs.writeFile(path.join(root, name), 'work');
    expect((await digest(root)).files[name]).toMatch(/^unreadable:.*newline/);
    expect(await codeStateFingerprint(root)).toMatchObject({ ok: false });
  });

  // Only Linux file systems store a name that is not UTF-8.
  it.runIf(process.platform === 'linux')('reports a name that is not UTF-8 instead of dropping the file', async () => {
    const name = Buffer.concat([Buffer.from(`${root}/bad-`), Buffer.from([0xff])]);
    await fs.writeFile(name, 'work');
    expect((await digest(root)).files['bad-\uFFFD']).toMatch(/^unreadable:.*UTF-8/);
    expect(await codeStateFingerprint(root)).toMatchObject({ ok: false });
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
