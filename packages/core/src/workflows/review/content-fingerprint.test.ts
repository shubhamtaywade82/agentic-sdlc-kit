import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeReviewContentFingerprint } from './content-fingerprint.js';

function git(root: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    encoding: 'utf8',
  }).trim();
}

async function fingerprint(root: string, revision: string): Promise<string> {
  const res = await computeReviewContentFingerprint(root, revision);
  if (!res.ok) throw new Error(res.error.message);
  return res.value;
}

describe('computeReviewContentFingerprint', () => {
  let root: string;
  let pinned: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-fingerprint-'));
    git(root, ['init', '-q']);
    await fs.writeFile(path.join(root, 'app.rb'), 'class App; end\n');
    git(root, ['add', 'app.rb']);
    git(root, ['commit', '-q', '-m', 'base']);
    pinned = git(root, ['rev-parse', 'HEAD']);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('is stable when nothing changed relative to the pinned revision', async () => {
    expect(await fingerprint(root, pinned)).toBe(await fingerprint(root, pinned));
  });

  it('changes when a tracked file is edited after the review was pinned', async () => {
    const before = await fingerprint(root, pinned);
    await fs.writeFile(path.join(root, 'app.rb'), 'class App; def x; end; end\n');
    expect(await fingerprint(root, pinned)).not.toBe(before);
  });

  it('changes when an untracked file is added', async () => {
    const before = await fingerprint(root, pinned);
    await fs.writeFile(path.join(root, 'new_service.rb'), 'class NewService; end\n');
    expect(await fingerprint(root, pinned)).not.toBe(before);
  });

  it('is unchanged by staging the same bytes', async () => {
    await fs.writeFile(path.join(root, 'app.rb'), 'class App; def x; end; end\n');
    const unstaged = await fingerprint(root, pinned);
    git(root, ['add', 'app.rb']);
    expect(await fingerprint(root, pinned)).toBe(unstaged);
  });

  it('is unchanged by committing the reviewed content', async () => {
    await fs.writeFile(path.join(root, 'app.rb'), 'class App; def x; end; end\n');
    const reviewed = await fingerprint(root, pinned);
    git(root, ['add', 'app.rb']);
    git(root, ['commit', '-q', '-m', 'change']);
    expect(await fingerprint(root, pinned)).toBe(reviewed);
  });

  it('ignores kit runtime state written during the review', async () => {
    const before = await fingerprint(root, pinned);
    await fs.mkdir(path.join(root, '.ai-kit', 'state'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'state', 'REV-1.json'), '{}\n');
    expect(await fingerprint(root, pinned)).toBe(before);
  });

  it('changes when a tracked symlink is retargeted to a file with the same bytes', async () => {
    await fs.copyFile(path.join(root, 'app.rb'), path.join(root, 'copy.rb'));
    await fs.symlink('app.rb', path.join(root, 'link.rb'));
    git(root, ['add', 'link.rb']);
    const before = await fingerprint(root, pinned);
    await fs.rm(path.join(root, 'link.rb'));
    await fs.symlink('copy.rb', path.join(root, 'link.rb'));
    expect(await fingerprint(root, pinned)).not.toBe(before);
  });

  it('changes when a tracked symlink is left dangling instead of deleted', async () => {
    await fs.rm(path.join(root, 'app.rb'));
    const deleted = await fingerprint(root, pinned);
    await fs.symlink('missing.rb', path.join(root, 'app.rb'));
    expect(await fingerprint(root, pinned)).not.toBe(deleted);
  });

  it('tells a symlink from a regular file with the same bytes', async () => {
    await fs.symlink('app.rb', path.join(root, 'link.rb'));
    const linked = await fingerprint(root, pinned);
    await fs.rm(path.join(root, 'link.rb'));
    await fs.copyFile(path.join(root, 'app.rb'), path.join(root, 'link.rb'));
    expect(await fingerprint(root, pinned)).not.toBe(linked);
  });

  it.skipIf(process.platform === 'win32')('finishes when a tracked file became a FIFO', async () => {
    await fs.rm(path.join(root, 'app.rb'));
    execFileSync('mkfifo', [path.join(root, 'app.rb')]);
    expect(await fingerprint(root, pinned)).toMatch(/^[0-9a-f]{64}$/);
  }, 5000);

  it.skipIf(process.platform === 'win32')('finishes when a symlink points to a FIFO', async () => {
    execFileSync('mkfifo', [path.join(root, 'pipe')]);
    await fs.symlink('pipe', path.join(root, 'link.rb'));
    expect(await fingerprint(root, pinned)).toMatch(/^[0-9a-f]{64}$/);
  }, 5000);

  it('fails closed when the pinned revision does not exist', async () => {
    const res = await computeReviewContentFingerprint(root, 'NO_GIT_HEAD');
    expect(res.ok).toBe(false);
  });
});
