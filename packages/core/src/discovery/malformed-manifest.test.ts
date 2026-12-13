// packages/core/src/discovery/malformed-manifest.test.ts
//
// A package.json that exists but is not JSON fails the scan. The legacy detector treated it as absent, so a
// repository with a broken manifest was profiled without its Node commands and still reported success.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileSystemRepositoryScanner } from './repository-scanner.js';

describe('a package.json that is not valid JSON', () => {
  let tmp = '';

  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-manifest-'));
  });

  afterEach(async () => {
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('fails the scan, even when another stack is present', async () => {
    await fs.writeFile(path.join(tmp, 'package.json'), '{ "name": ');
    await fs.writeFile(path.join(tmp, 'Gemfile'), 'gem "rails"\n');
    const r = await new FileSystemRepositoryScanner().scan(tmp);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('DISCOVERY_FAILED');
      expect(r.error.message).toContain('package.json is not valid JSON');
    }
  });

  it('is accepted once the manifest parses', async () => {
    await fs.writeFile(path.join(tmp, 'package.json'), '{ "name": "app" }');
    const r = await new FileSystemRepositoryScanner().scan(tmp);
    expect(r.ok).toBe(true);
  });
});
