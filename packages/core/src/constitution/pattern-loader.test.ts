import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadPatterns, PATTERNS_DIR_RELATIVE } from './pattern-loader.js';

const PATTERN = `schemaVersion: 1
id: service-object
name: Service object
category: architecture
problem: Business logic leaks into controllers.
whenToUse:
  - Operations span several models.
whenNotToUse:
  - A single model update.
simplerAlternatives:
  - A model method.
structure: A class with one public call method.
tradeOffs: []
examples:
  - stack: ruby-rails
    path: app/services/base_service.rb
testingStrategy: Unit-test the call method with its failure paths.
relatedPatterns: []
antiPatterns: []
`;

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'kit-patterns-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('loadPatterns', () => {
  it('returns no patterns when the directory is absent', async () => {
    expect(await loadPatterns(root)).toEqual({ ok: true, value: [] });
  });

  it('loads a valid pattern', async () => {
    await mkdir(path.join(root, PATTERNS_DIR_RELATIVE), { recursive: true });
    await writeFile(path.join(root, PATTERNS_DIR_RELATIVE, 'service-object.yml'), PATTERN);
    const res = await loadPatterns(root);
    expect(res.ok && res.value.map((p) => p.id)).toEqual(['service-object']);
  });

  it('fails closed on an invalid pattern, naming the file', async () => {
    await mkdir(path.join(root, PATTERNS_DIR_RELATIVE), { recursive: true });
    await writeFile(path.join(root, PATTERNS_DIR_RELATIVE, 'bad.yml'), 'id: nope\n');
    const res = await loadPatterns(root);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.details?.file).toBe('bad.yml');
  });
});
