// packages/cli/src/application/packs/registry.test.ts

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSTALLED_PACKS_RELATIVE, PACK_LOCK_RELATIVE, readPackTree } from '@agentic-sdlc-kit/core';
import { installPack, listPacks, removePack } from './registry.js';
import { loadPacks, SHIPPED_PACK_DIR } from '../first-party-packs.js';

let scratch: string[] = [];
let project: string;

beforeEach(async () => {
  project = await tempDir();
});

afterEach(async () => {
  await Promise.all(scratch.map((d) => fs.rm(d, { recursive: true, force: true })));
  scratch = [];
});

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-registry-'));
  scratch.push(dir);
  return dir;
}

/** JSON is a subset of YAML 1.2, so the fixture manifest is written as JSON without a YAML dependency here. */
function manifest(id: string, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schemaVersion: 1,
    id,
    name: id,
    description: `${id} test pack`,
    version: '1.0.0',
    stacks: [`${id}-stack`],
    kitCompatibility: '>=1.0.0',
    ...overrides,
  }, null, 2);
}

/** A candidate pack directory whose basename is its id, as admission requires. */
async function candidate(id: string, text = manifest(id)): Promise<string> {
  const dir = path.join(await tempDir(), id);
  await fs.mkdir(path.join(dir, 'assets'), { recursive: true });
  await fs.writeFile(path.join(dir, 'pack.yml'), text);
  await fs.writeFile(path.join(dir, 'assets', 'guide.md'), `# ${id}\n`);
  return dir;
}

async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(() => true, () => false);
}

describe('installPack', () => {
  it('copies the pack and pins its digest, and the pinned copy verifies on list', async () => {
    const src = await candidate('stack-pack');
    const expected = await readPackTree(src);
    if (!expected.ok) throw new Error('fixture unreadable');

    const out = await installPack(project, src);
    expect(out).toEqual({ ok: true, id: 'stack-pack', digest: expected.digest });

    const installed = path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack');
    expect(await fs.readFile(path.join(installed, 'assets', 'guide.md'), 'utf8')).toBe('# stack-pack\n');
    const lock = JSON.parse(await fs.readFile(path.join(project, PACK_LOCK_RELATIVE), 'utf8'));
    expect(lock).toEqual({
      schema: 'packs-lock/1',
      schemaVersion: 1,
      packs: [{ id: 'stack-pack', digest: expected.digest }],
    });

    const listed = await listPacks(project);
    expect(listed.entries.map((e) => [e.id, e.state])).toEqual([['stack-pack', 'verified']]);
    expect(listed.diagnostics).toEqual([]);
  });

  it('refuses a pack that claims a stack the shipped pack already owns, and writes nothing', async () => {
    const src = await candidate('rival-pack', manifest('rival-pack', { stacks: ['ruby-rails'] }));
    const out = await installPack(project, src);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/stack-conflict|ruby-rails/);
    expect(await exists(path.join(project, '.ai-kit'))).toBe(false);
  });

  it('refuses a manifest the schema rejects, and writes nothing', async () => {
    const src = await candidate('broken-pack', 'schemaVersion: 1\nid: broken-pack\n');
    const out = await installPack(project, src);
    expect(out.ok).toBe(false);
    expect(await exists(path.join(project, '.ai-kit'))).toBe(false);
  });

  it('refuses a directory whose name is not the manifest id, and writes nothing', async () => {
    const src = await candidate('other-name', manifest('stack-pack'));
    const out = await installPack(project, src);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/id-mismatch|does not match|id/);
    expect(await exists(path.join(project, '.ai-kit'))).toBe(false);
  });

  it('refuses a source tree that contains a symbolic link, and writes nothing', async () => {
    const src = await candidate('stack-pack');
    await fs.symlink('/etc/hostname', path.join(src, 'assets', 'leak'));
    const out = await installPack(project, src);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/symbolic link/);
    expect(await exists(path.join(project, '.ai-kit'))).toBe(false);
  });

  it('refuses a second install of the same id instead of overwriting', async () => {
    const src = await candidate('stack-pack');
    expect((await installPack(project, src)).ok).toBe(true);
    const again = await installPack(project, src);
    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.message).toMatch(/already installed/);
  });

  it('refuses an id longer than the lock allows, before anything is left unpinned', async () => {
    const id = 'a'.repeat(65);
    const out = await installPack(project, await candidate(id));
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/not a valid pack id/);
    expect(await exists(path.join(project, INSTALLED_PACKS_RELATIVE, id))).toBe(false);
    expect((await listPacks(project)).entries).toEqual([]);
  });

  it('refuses an install while the shipped packs cannot be read, rather than judging against a partial set', async () => {
    const realReaddir = fs.readdir.bind(fs);
    const readdir = vi.spyOn(fs, 'readdir').mockImplementation((async (target: unknown, options?: unknown) => {
      if (String(target) === SHIPPED_PACK_DIR) {
        throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
      }
      return realReaddir(target as string, options as never);
    }) as typeof fs.readdir);
    try {
      const out = await installPack(project, await candidate('stack-pack'));
      expect(out.ok).toBe(false);
      if (out.ok) return;
      expect(out.message).toMatch(/shipped packs are not fully readable/);
      expect(await exists(path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack'))).toBe(false);
    } finally {
      readdir.mockRestore();
    }
  });

  it('refuses a candidate whose manifest id names an installed pack while its directory has another name', async () => {
    expect((await installPack(project, await candidate('alpha'))).ok).toBe(true);
    const renamed = await candidate('beta', manifest('alpha'));
    const out = await installPack(project, renamed);
    expect(out.ok).toBe(false);
    expect(await exists(path.join(project, INSTALLED_PACKS_RELATIVE, 'beta'))).toBe(false);
    expect((await listPacks(project)).entries.map((e) => e.id)).toEqual(['alpha']);
  });

  it('refuses a same-named candidate while the installed pack of that name has changed bytes', async () => {
    expect((await installPack(project, await candidate('alpha'))).ok).toBe(true);
    await fs.writeFile(path.join(project, INSTALLED_PACKS_RELATIVE, 'alpha', 'assets', 'guide.md'), 'edited\n');
    const out = await installPack(project, await candidate('alpha'));
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/already installed/);
  });

  it('refuses to write over a lock it cannot parse, so corrupt state is not silently replaced', async () => {
    const src = await candidate('stack-pack');
    await fs.mkdir(path.join(project, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(project, PACK_LOCK_RELATIVE), '{ corrupt');
    const out = await installPack(project, src);
    expect(out.ok).toBe(false);
    expect(await fs.readFile(path.join(project, PACK_LOCK_RELATIVE), 'utf8')).toBe('{ corrupt');
  });
});

describe('removePack', () => {
  it('reports a removal the disk refuses as a refusal, not a throw, and leaves the leftover unpinned', async () => {
    await installPack(project, await candidate('stack-pack'));
    const rm = vi.spyOn(fs, 'rm').mockRejectedValueOnce(Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }));
    try {
      const out = await removePack(project, 'stack-pack');
      expect(out.ok).toBe(false);
      if (out.ok) return;
      expect(out.message).toMatch(/EBUSY/);
      expect(await exists(path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack'))).toBe(true);
      const listed = await listPacks(project);
      expect(listed.entries).toEqual([]);
      expect(listed.diagnostics).toEqual([expect.objectContaining({ refusal: 'unlocked-pack' })]);
    } finally {
      rm.mockRestore();
    }
  });

  it('refuses a removal whose lock write fails, and leaves the pack installed and pinned', async () => {
    await installPack(project, await candidate('stack-pack'));
    const write = vi
      .spyOn(fs, 'writeFile')
      .mockRejectedValueOnce(Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }));
    try {
      const out = await removePack(project, 'stack-pack');
      expect(out.ok).toBe(false);
      if (out.ok) return;
      expect(out.message).toMatch(/lock could not be written, so the pack is unchanged/);
      expect(out.message).toMatch(/EACCES/);
      expect(await exists(path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack'))).toBe(true);
      expect((await listPacks(project)).entries).toEqual([expect.objectContaining({ id: 'stack-pack' })]);
    } finally {
      write.mockRestore();
    }
  });

  it('deletes the copy and its lock entry', async () => {
    const src = await candidate('stack-pack');
    await installPack(project, src);
    const out = await removePack(project, 'stack-pack');
    expect(out).toEqual({ ok: true, id: 'stack-pack' });
    expect(await exists(path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack'))).toBe(false);
    expect((await listPacks(project)).entries).toEqual([]);
  });

  it('refuses an id that is not installed', async () => {
    const out = await removePack(project, 'never-installed');
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/not installed/);
  });

  it('refuses a traversal id before touching the filesystem', async () => {
    const out = await removePack(project, '../escape');
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.message).toMatch(/invalid pack id/);
  });
});

describe('listPacks and loadPacks', () => {
  it('refuses a pack edited after install: list says modified and the loader does not load it', async () => {
    const src = await candidate('stack-pack');
    await installPack(project, src);
    await fs.writeFile(
      path.join(project, INSTALLED_PACKS_RELATIVE, 'stack-pack', 'pack.yml'),
      manifest('stack-pack', { description: 'edited after install' }),
    );

    const listed = await listPacks(project);
    expect(listed.entries.map((e) => e.state)).toEqual(['modified']);

    const load = await loadPacks(project);
    expect(load.packs.map((p) => p.manifest.id)).not.toContain('stack-pack');
    expect(load.diagnostics).toEqual([
      expect.objectContaining({ refusal: 'digest-mismatch' }),
    ]);
  });

  it('loads a verified installed pack alongside the shipped set', async () => {
    const src = await candidate('stack-pack');
    await installPack(project, src);
    const load = await loadPacks(project);
    const ids = load.packs.map((p) => p.manifest.id);
    expect(ids).toContain('stack-pack');
    expect(ids).toContain('ruby-rails');
    expect(load.diagnostics).toEqual([]);
  });

  it('fails closed on a corrupt lock: list reports it and the loader loads no installed pack', async () => {
    await fs.mkdir(path.join(project, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(project, PACK_LOCK_RELATIVE), 'not json');
    const listed = await listPacks(project);
    expect(listed.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
    const load = await loadPacks(project);
    expect(load.diagnostics).toEqual([expect.objectContaining({ refusal: 'lock-invalid' })]);
    expect(load.packs.map((p) => p.manifest.id)).toContain('ruby-rails');
  });
});
