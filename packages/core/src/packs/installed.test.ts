// packages/core/src/packs/installed.test.ts

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INSTALLED_PACKS_RELATIVE,
  PACK_LOCK_RELATIVE,
  readInstalledPacks,
  readPackLock,
  writePackLock,
} from './installed.js';
import { readPackTree } from './tree-digest.js';

let scratch: string[] = [];

async function tempRoot(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-installed-'));
  scratch.push(dir);
  return dir;
}

async function writeFiles(dir: string, files: Record<string, string>): Promise<void> {
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, text);
  }
}

const MANIFEST = 'id: stack-pack\nname: Stack\n';

/** Installs a pack the way the registry does: copy the tree, pin its digest in the lock. */
async function install(root: string, id: string, files: Record<string, string>): Promise<string> {
  const dir = path.join(root, INSTALLED_PACKS_RELATIVE, id);
  await writeFiles(dir, files);
  const read = await readPackTree(dir);
  if (!read.ok) throw new Error(`seed refused: ${read.refusal}`);
  const current = await readPackLock(root);
  const packs = current.ok ? current.lock.packs : [];
  await writePackLock(root, { schema: 'packs-lock/1', packs: [...packs, { id, digest: read.digest }] });
  return dir;
}

afterEach(async () => {
  await Promise.all(scratch.map((d) => fs.rm(d, { recursive: true, force: true })));
  scratch = [];
});

describe('readInstalledPacks', () => {
  it('reports nothing when no lock and no installed directory exist', async () => {
    const read = await readInstalledPacks(await tempRoot());
    expect(read.entries).toEqual([]);
    expect(read.sources).toEqual([]);
    expect(read.diagnostics).toEqual([]);
  });

  it('loads a locked pack whose bytes match its pinned digest', async () => {
    const root = await tempRoot();
    const dir = await install(root, 'stack-pack', { 'pack.yml': MANIFEST, 'assets/a.md': 'a' });
    const read = await readInstalledPacks(root);
    expect(read.entries).toHaveLength(1);
    expect(read.entries[0]?.state).toBe('verified');
    expect(read.diagnostics).toEqual([]);
    expect(read.sources).toEqual([
      { dirName: 'stack-pack', source: path.join(dir, 'pack.yml'), text: MANIFEST },
    ]);
  });

  it('refuses a pack whose bytes changed after install, and names the digest mismatch', async () => {
    const root = await tempRoot();
    const dir = await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await fs.writeFile(path.join(dir, 'pack.yml'), 'id: stack-pack\nname: Edited\n');
    const read = await readInstalledPacks(root);
    expect(read.entries[0]?.state).toBe('modified');
    expect(read.sources).toEqual([]);
    expect(read.diagnostics).toEqual([
      expect.objectContaining({ refusal: 'digest-mismatch', source: dir }),
    ]);
  });

  it('refuses a pack that gained a file after install', async () => {
    const root = await tempRoot();
    const dir = await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await fs.writeFile(path.join(dir, 'injected.md'), 'x');
    const read = await readInstalledPacks(root);
    expect(read.entries[0]?.state).toBe('modified');
    expect(read.sources).toEqual([]);
  });

  it('refuses a pack that contains a symlink, rather than following it', async () => {
    const root = await tempRoot();
    const dir = await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await fs.symlink('/etc/hostname', path.join(dir, 'leak'));
    const read = await readInstalledPacks(root);
    expect(read.entries[0]?.state).toBe('modified');
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'symlink' })]);
    expect(read.sources).toEqual([]);
  });

  it('reports a locked pack whose directory is gone as missing', async () => {
    const root = await tempRoot();
    const dir = await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await fs.rm(dir, { recursive: true });
    const read = await readInstalledPacks(root);
    expect(read.entries[0]?.state).toBe('missing');
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'pack-missing' })]);
    expect(read.sources).toEqual([]);
  });

  it('reports a stray plain file in the installed directory as not a pack, and loads nothing from it', async () => {
    const root = await tempRoot();
    await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await writeFiles(path.join(root, INSTALLED_PACKS_RELATIVE), { 'README.md': 'notes\n' });
    const read = await readInstalledPacks(root);
    expect(read.entries.map((e) => e.id)).toEqual(['stack-pack']);
    expect(read.diagnostics).toEqual([
      expect.objectContaining({
        refusal: 'unlocked-pack',
        message: expect.stringContaining('"README.md" is in .ai-kit/packs but is not a directory'),
      }),
    ]);
  });

  it('refuses an installed directory the lock does not pin', async () => {
    const root = await tempRoot();
    await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await writeFiles(path.join(root, INSTALLED_PACKS_RELATIVE, 'smuggled'), { 'pack.yml': MANIFEST });
    const read = await readInstalledPacks(root);
    expect(read.sources.map((s) => s.dirName)).toEqual(['stack-pack']);
    expect(read.diagnostics).toEqual([
      expect.objectContaining({ refusal: 'unlocked-pack', message: expect.stringContaining('smuggled') }),
    ]);
  });

  it('fails closed on a corrupt lock: no installed pack loads at all', async () => {
    const root = await tempRoot();
    await install(root, 'stack-pack', { 'pack.yml': MANIFEST });
    await fs.writeFile(path.join(root, PACK_LOCK_RELATIVE), '{ not json');
    const read = await readInstalledPacks(root);
    expect(read.entries).toEqual([]);
    expect(read.sources).toEqual([]);
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
  });

  it('fails closed on a lock that is a symbolic link, rather than following it', async () => {
    const root = await tempRoot();
    const elsewhere = path.join(await tempRoot(), 'lock.json');
    await writeFiles(path.dirname(elsewhere), { 'lock.json': JSON.stringify({ schema: 'packs-lock/1', packs: [] }) });
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.symlink(elsewhere, path.join(root, PACK_LOCK_RELATIVE));
    const read = await readInstalledPacks(root);
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
    expect(read.sources).toEqual([]);
  });

  it('fails closed on a lock with an unknown schema version', async () => {
    const root = await tempRoot();
    await writeFiles(root, {
      [PACK_LOCK_RELATIVE]: JSON.stringify({ schema: 'packs-lock/9', packs: [] }),
    });
    const read = await readInstalledPacks(root);
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
  });

  it('fails closed on a lock whose id could escape the installed directory', async () => {
    const root = await tempRoot();
    const digest = 'a'.repeat(64);
    await writeFiles(root, {
      [PACK_LOCK_RELATIVE]: JSON.stringify({
        schema: 'packs-lock/1',
        packs: [{ id: '../escape', digest }],
      }),
    });
    const read = await readInstalledPacks(root);
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
    expect(read.sources).toEqual([]);
  });

  it('fails closed on a lock that pins the same id twice', async () => {
    const root = await tempRoot();
    const digest = 'b'.repeat(64);
    await writeFiles(root, {
      [PACK_LOCK_RELATIVE]: JSON.stringify({
        schema: 'packs-lock/1',
        packs: [
          { id: 'stack-pack', digest },
          { id: 'stack-pack', digest },
        ],
      }),
    });
    const read = await readInstalledPacks(root);
    expect(read.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
  });
});

describe('writePackLock / readPackLock', () => {
  it('round-trips a lock, sorted by id, and leaves no temporary file behind', async () => {
    const root = await tempRoot();
    const digest = 'c'.repeat(64);
    await writePackLock(root, {
      schema: 'packs-lock/1',
      packs: [
        { id: 'zeta', digest },
        { id: 'alpha', digest },
      ],
    });
    const back = await readPackLock(root);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.lock.packs.map((p) => p.id)).toEqual(['alpha', 'zeta']);
    const entries = await fs.readdir(path.join(root, '.ai-kit'));
    expect(entries).toEqual(['packs.lock.json']);
  });

  it('gives each lock write its own temp file, so two writes in one process never share a temp name', async () => {
    const root = await tempRoot();
    const writes = vi.spyOn(fs, 'writeFile');
    try {
      await Promise.all([
        writePackLock(root, { schema: 'packs-lock/1', packs: [] }),
        writePackLock(root, { schema: 'packs-lock/1', packs: [] }),
      ]);
      const temps = writes.mock.calls.map((call) => String(call[0])).filter((p) => p.endsWith('.tmp'));
      expect(temps).toHaveLength(2);
      expect(new Set(temps).size).toBe(2);
    } finally {
      writes.mockRestore();
    }
  });

  it('reads a missing lock as an empty lock, not as an error', async () => {
    const back = await readPackLock(await tempRoot());
    expect(back).toEqual({ ok: true, lock: { schema: 'packs-lock/1', schemaVersion: 1, packs: [] } });
  });
});
