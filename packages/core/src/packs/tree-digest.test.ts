// packages/core/src/packs/tree-digest.test.ts

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_PACK_FILE_BYTES,
  MAX_PACK_FILES,
  digestPackFiles,
  readPackTree,
  type PackFile,
} from './tree-digest.js';

let scratch: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-tree-'));
  scratch.push(dir);
  return dir;
}

async function writeTree(root: string, files: Record<string, string>): Promise<void> {
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, text);
  }
}

async function digestOf(files: Record<string, string>): Promise<string> {
  const dir = await tempDir();
  await writeTree(dir, files);
  const read = await readPackTree(dir);
  if (!read.ok) throw new Error(`unexpected refusal: ${read.refusal} ${read.message}`);
  return read.digest;
}

afterEach(async () => {
  await Promise.all(scratch.map((d) => fs.rm(d, { recursive: true, force: true })));
  scratch = [];
});

describe('readPackTree / digestPackFiles', () => {
  it('is independent of the order files were created in', async () => {
    const a = await digestOf({ 'pack.yml': 'id: x\n', 'assets/b.txt': 'b', 'assets/a.txt': 'a' });
    const b = await digestOf({ 'assets/a.txt': 'a', 'assets/b.txt': 'b', 'pack.yml': 'id: x\n' });
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });

  it('changes when one byte of content changes', async () => {
    const before = await digestOf({ 'pack.yml': 'id: x\n' });
    const after = await digestOf({ 'pack.yml': 'id: y\n' });
    expect(after).not.toBe(before);
  });

  it('changes when a file is added', async () => {
    const before = await digestOf({ 'pack.yml': 'id: x\n' });
    const after = await digestOf({ 'pack.yml': 'id: x\n', 'extra.md': '' });
    expect(after).not.toBe(before);
  });

  it('changes when identical content moves to another path', async () => {
    const before = await digestOf({ 'pack.yml': 'id: x\n', 'a.txt': 'same' });
    const after = await digestOf({ 'pack.yml': 'id: x\n', 'b.txt': 'same' });
    expect(after).not.toBe(before);
  });

  it('does not let a boundary shift between path and content collide', async () => {
    const left = await digestOf({ 'ab': 'c' });
    const right = await digestOf({ 'a': 'bc' });
    expect(left).not.toBe(right);
  });

  it('returns every regular file with its posix relative path', async () => {
    const dir = await tempDir();
    await writeTree(dir, { 'pack.yml': 'id: x\n', 'assets/nested/k.txt': 'k' });
    const read = await readPackTree(dir);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const paths = read.files.map((f: PackFile) => f.path);
    expect(paths).toEqual(['assets/nested/k.txt', 'pack.yml']);
  });

  it('refuses a symlink inside the tree and names it', async () => {
    const dir = await tempDir();
    await writeTree(dir, { 'pack.yml': 'id: x\n' });
    await fs.symlink('/etc/hostname', path.join(dir, 'leak'));
    const read = await readPackTree(dir);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toBe('symlink');
    expect(read.path).toBe(path.join(dir, 'leak'));
  });

  it('refuses a root that is itself a symlink', async () => {
    const dir = await tempDir();
    await writeTree(dir, { 'pack.yml': 'id: x\n' });
    const link = path.join(await tempDir(), 'link');
    await fs.symlink(dir, link);
    const read = await readPackTree(link);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toBe('symlink');
  });

  it('refuses a path that is not a directory', async () => {
    const dir = await tempDir();
    await writeTree(dir, { 'pack.yml': 'id: x\n' });
    const read = await readPackTree(path.join(dir, 'pack.yml'));
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toBe('not-a-directory');
  });

  it('refuses a missing directory as unreadable rather than as empty', async () => {
    const read = await readPackTree(path.join(await tempDir(), 'absent'));
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toBe('unreadable');
  });

  it('refuses a tree over the file-count bound', async () => {
    const dir = await tempDir();
    const files: Record<string, string> = {};
    for (let i = 0; i <= MAX_PACK_FILES; i += 1) files[`f${i}.txt`] = '';
    await writeTree(dir, files);
    const read = await readPackTree(dir);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toBe('too-large');
  });

  it('refuses a single file over the per-file byte bound', async () => {
    const dir = await tempDir();
    await writeTree(dir, { 'big.bin': 'x'.repeat(MAX_PACK_FILE_BYTES + 1) });
    const read = await readPackTree(dir);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.refusal).toBe('too-large');
  });

  it('digests the bytes it returns, so a later edit on disk does not change the digest it reported', async () => {
    const dir = await tempDir();
    await writeTree(dir, { 'pack.yml': 'id: x\n' });
    const read = await readPackTree(dir);
    if (!read.ok) throw new Error('expected a readable tree');
    await fs.writeFile(path.join(dir, 'pack.yml'), 'id: z\n');
    expect(digestPackFiles(read.files)).toBe(read.digest);
  });
});
