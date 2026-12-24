import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectHost } from './host-detection.js';

const dirs: string[] = [];

function makeHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kit-host-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('detectHost', () => {
  it('prefers Claude Code environment variables', () => {
    const home = makeHome();
    expect(detectHost({ CLAUDECODE: '1' } as NodeJS.ProcessEnv, home)).toBe('claude-code');
  });

  it('detects Claude Code from settings', () => {
    const home = makeHome();
    mkdirSync(path.join(home, '.claude'), { recursive: true });
    writeFileSync(path.join(home, '.claude', 'settings.json'), '{}');
    expect(detectHost({ HOME: home } as NodeJS.ProcessEnv, makeHome())).toBe('claude-code');
  });

  it('never reads the real home when HOME is unset', () => {
    expect(detectHost({} as NodeJS.ProcessEnv, makeHome())).toBe('unknown');
  });

  it('detects OpenCode', () => {
    const home = makeHome();
    writeFileSync(path.join(home, 'opencode.json'), '{}');
    expect(detectHost({ HOME: home } as NodeJS.ProcessEnv, home)).toBe('opencode');
  });

  it('returns unknown when no signal exists', () => {
    const home = makeHome();
    expect(detectHost({ HOME: home } as NodeJS.ProcessEnv, home)).toBe('unknown');
  });
});
