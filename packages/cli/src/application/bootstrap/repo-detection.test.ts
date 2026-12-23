import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectRepoProfile } from './repo-detection.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('detectRepoProfile', () => {
  it('detects Rails', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-repo-'));
    dirs.push(dir);
    writeFileSync(path.join(dir, 'Gemfile'), "gem 'rails'\n");
    expect(detectRepoProfile(dir)).toBe('rails');
  });

  it('detects Node TypeScript', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-repo-'));
    dirs.push(dir);
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { typescript: '5' } }));
    expect(detectRepoProfile(dir)).toBe('node-typescript');
  });

  it('detects monorepo', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-repo-'));
    dirs.push(dir);
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ workspaces: ['packages/*'] }));
    expect(detectRepoProfile(dir)).toBe('monorepo');
  });

  it('falls back to essential', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-repo-'));
    dirs.push(dir);
    expect(detectRepoProfile(dir)).toBe('essential');
  });
});
