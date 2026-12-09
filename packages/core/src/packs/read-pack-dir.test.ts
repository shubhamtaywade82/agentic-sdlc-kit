import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stringify } from 'yaml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadPackDirectory, MAX_MANIFEST_BYTES, readPackDirectory } from './read-pack-dir.js';
import type { PackSetResult } from './load.js';

const KIT = '1.19.0';

let scratch: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-packs-'));
  scratch.push(dir);
  return dir;
}

function manifestText(id: string): string {
  return stringify({
    schemaVersion: 1,
    id,
    name: id,
    description: id,
    version: '1.0.0',
    stacks: [`${id}-stack`],
    kitCompatibility: '>=1.0.0 <2.0.0',
  });
}

async function writePack(root: string, dir: string, text: string): Promise<void> {
  await fs.mkdir(path.join(root, dir), { recursive: true });
  await fs.writeFile(path.join(root, dir, 'pack.yml'), text, 'utf8');
}

function loaded(result: PackSetResult): string[] {
  return result.packs.map((p) => p.manifest.id);
}

function codes(result: PackSetResult): string[] {
  return result.diagnostics.map((d) => `${d.source} ${d.refusal}`).sort();
}

beforeEach(() => {
  scratch = [];
});

afterEach(async () => {
  await Promise.all(scratch.map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('readPackDirectory', () => {
  it('reads one manifest per directory, named by the directory', async () => {
    const root = await tempDir();
    await writePack(root, 'beta', manifestText('beta'));
    await writePack(root, 'alpha', manifestText('alpha'));
    const read = await readPackDirectory(root);
    expect(read.sources.map((s) => s.dirName)).toEqual(['alpha', 'beta']);
    expect(read.sources[0]?.source).toBe(path.join(root, 'alpha', 'pack.yml'));
    expect(read.diagnostics).toEqual([]);
  });

  it('ignores plain files at the top level, since packs are directories', async () => {
    const root = await tempDir();
    await fs.writeFile(path.join(root, 'README.md'), '# packs', 'utf8');
    expect((await readPackDirectory(root)).diagnostics).toEqual([]);
  });

  it('reports a directory without a manifest rather than skipping it', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, 'empty'));
    const read = await readPackDirectory(root);
    expect(read.sources).toEqual([]);
    expect(read.diagnostics.map((d) => d.refusal)).toEqual(['unreadable']);
  });

  it('reports a missing root as unreadable', async () => {
    const root = await tempDir();
    const missing = path.join(root, 'absent');
    const read = await readPackDirectory(missing);
    expect(read.diagnostics).toEqual([
      expect.objectContaining({ source: missing, refusal: 'unreadable' }),
    ]);
  });

  it('does not follow a symlinked pack directory, even one holding a valid pack', async () => {
    const outside = await tempDir();
    await writePack(outside, 'gamma', manifestText('gamma'));
    const root = await tempDir();
    await fs.symlink(path.join(outside, 'gamma'), path.join(root, 'gamma'));
    const result = await loadPackDirectory(root, KIT);
    expect(loaded(result)).toEqual([]);
    expect(codes(result)).toEqual([`${path.join(root, 'gamma')} symlink`]);
  });

  it('does not follow a symlinked manifest', async () => {
    const outside = await tempDir();
    await fs.writeFile(path.join(outside, 'delta.yml'), manifestText('delta'), 'utf8');
    const root = await tempDir();
    await fs.mkdir(path.join(root, 'delta'));
    await fs.symlink(path.join(outside, 'delta.yml'), path.join(root, 'delta', 'pack.yml'));
    const result = await loadPackDirectory(root, KIT);
    expect(loaded(result)).toEqual([]);
    expect(codes(result)).toEqual([`${path.join(root, 'delta', 'pack.yml')} symlink`]);
  });

  it('refuses a manifest over the size limit without parsing it', async () => {
    const root = await tempDir();
    await writePack(root, 'big', 'x'.repeat(MAX_MANIFEST_BYTES + 1));
    const result = await loadPackDirectory(root, KIT);
    expect(codes(result)).toEqual([`${path.join(root, 'big', 'pack.yml')} unreadable`]);
  });

  it('accepts a manifest exactly at the size limit as text, leaving validation to the loader', async () => {
    const root = await tempDir();
    const padded =
      manifestText('edge') + '#'.repeat(MAX_MANIFEST_BYTES - manifestText('edge').length);
    await writePack(root, 'edge', padded);
    const read = await readPackDirectory(root);
    expect(read.diagnostics).toEqual([]);
    expect(read.sources[0]?.text).toHaveLength(MAX_MANIFEST_BYTES);
  });
});

describe('loadPackDirectory', () => {
  it('loads a directory of valid packs', async () => {
    const root = await tempDir();
    await writePack(root, 'alpha', manifestText('alpha'));
    await writePack(root, 'beta', manifestText('beta'));
    const result = await loadPackDirectory(root, KIT);
    expect(loaded(result)).toEqual(['alpha', 'beta']);
    expect(result.diagnostics).toEqual([]);
  });

  it('refuses a pack whose id disagrees with its directory, and keeps the rest', async () => {
    const root = await tempDir();
    await writePack(root, 'alpha', manifestText('beta'));
    await writePack(root, 'gamma', manifestText('gamma'));
    const result = await loadPackDirectory(root, KIT);
    expect(codes(result)).toEqual([`${path.join(root, 'alpha', 'pack.yml')} id-mismatch`]);
    expect(loaded(result)).toEqual(['gamma']);
  });
});
