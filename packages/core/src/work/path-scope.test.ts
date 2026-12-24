import { describe, expect, it } from 'vitest';
import { checkPathScope, canonicalizeWithinRoot } from './path-scope.js';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

describe('path scope', () => {
  it('allows an in-scope path', () => {
    const report = checkPathScope({ paths: ['src/a.ts'], allowedPaths: ['src'] });
    expect(report.ok).toBe(true);
    expect(report.allowed).toEqual(['src/a.ts']);
  });

  it('denies traversal', () => {
    const report = checkPathScope({ paths: ['../secret'], allowedPaths: ['src'] });
    expect(report.ok).toBe(false);
    expect(report.denied[0]?.reason).toContain('traversal');
  });

  it('denies a protected path even when allowed', () => {
    const report = checkPathScope({ paths: ['.git/config'], allowedPaths: ['.git'] });
    expect(report.ok).toBe(false);
    expect(report.denied[0]?.reason).toContain('protected');
  });

  it('denies an out-of-scope path', () => {
    const report = checkPathScope({ paths: ['docs/x.md'], allowedPaths: ['src'] });
    expect(report.ok).toBe(false);
    expect(report.denied[0]?.reason).toContain('outside');
  });

  it('canonicalizes an existing in-root path', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-path-scope-'));
    await fs.mkdir(path.join(root, 'src'), { recursive: true });
    await fs.writeFile(path.join(root, 'src', 'a.ts'), 'x');
    const result = await canonicalizeWithinRoot(root, 'src/a.ts');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe('src/a.ts');
    await fs.rm(root, { recursive: true, force: true });
  });
});
