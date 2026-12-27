// packages/cli/src/commands/verdict-key.test.ts
//
// `kit verdict-key` through the dispatcher, in a temporary account home.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPLETION_VERDICT_TRUST_FILE } from '@agentic-sdlc-kit/contracts';
import { accountConfigDir, loadVerdictSigner, rotateVerdictKey, verdictKeyPath } from '@agentic-sdlc-kit/core';
import { createDispatcher } from '../application/dispatcher.js';
import { verdictKeyCommand } from './verdict-key.js';

let accountHome: string;
let output: string;
const keyHome = (): string => accountConfigDir()!;

const context = (argv: string[]) => ({
  argv,
  cwd: accountHome,
  stdout: (text: string) => void (output += text),
  stderr: (text: string) => void (output += text),
});

async function kit(...argv: string[]): Promise<number> {
  output = '';
  const { exitCode } = await createDispatcher().dispatch(context(['verdict-key', ...argv]));
  expect(output).not.toContain('PRIVATE KEY');
  return exitCode;
}

beforeEach(() => {
  accountHome = mkdtempSync(path.join(os.tmpdir(), 'kit-verdict-key-cli-'));
  vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: accountHome });
  vi.stubEnv('KIT_HOST', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(accountHome, { recursive: true, force: true });
});

describe('kit verdict-key', () => {
  it('should name the rotate command and create nothing when there is no key', async () => {
    expect(await kit()).toBe(1);
    expect(output).toContain('kit verdict-key rotate');
    expect(existsSync(keyHome())).toBe(false);
  });

  it('should print the key id, path and trust after a rotation', async () => {
    expect(await kit('rotate')).toBe(0);
    const signer = loadVerdictSigner(keyHome());
    if (signer.status !== 'ready') throw new Error(`expected ready, got ${signer.status}`);
    expect(output).toContain(signer.keyId);

    expect(await kit()).toBe(0);
    expect(output).toContain(signer.keyId);
    expect(output).toContain(verdictKeyPath(keyHome()));
    expect(output).toContain('trusted: yes');
  });

  it('should say a key is not trusted', async () => {
    await kit('rotate');
    rmSync(path.join(keyHome(), 'keys', COMPLETION_VERDICT_TRUST_FILE));
    expect(await kit()).toBe(1);
    expect(output).toContain('trusted: no');
  });

  it('should report a key it refuses to load', async () => {
    await kit('rotate');
    writeFileSync(verdictKeyPath(keyHome()), 'not a key');
    expect(await kit()).toBe(1);
    expect(output).toContain(verdictKeyPath(keyHome()));
  });

  it('should report a rotation that fails instead of throwing', async () => {
    mkdirSync(path.dirname(keyHome()));
    writeFileSync(keyHome(), 'a file where the directory belongs');
    expect(await kit('rotate')).toBe(1);
    expect(output).toContain('kit verdict-key');
  });

  it('should use only the account’s own keys, and say so to someone who keeps them elsewhere', async () => {
    const moved = path.join(accountHome, 'moved');
    rotateVerdictKey(path.join(moved, 'agentic-sdlc-kit'));
    vi.stubEnv('XDG_CONFIG_HOME', moved);
    expect(await kit()).toBe(1);
    expect(output).toContain(path.join(moved, 'agentic-sdlc-kit', 'keys'));
    expect(output).toContain('kit verdict-key rotate');

    expect(await kit('rotate')).toBe(0);
    expect(output).toContain(verdictKeyPath(keyHome()));
    expect(loadVerdictSigner(path.join(moved, 'agentic-sdlc-kit')).status).toBe('ready');
  });

  it('should refuse an account without a home directory', async () => {
    vi.spyOn(os, 'userInfo').mockImplementation(() => {
      throw new Error('ENOENT: no such user');
    });
    expect(await kit('rotate')).toBe(1);
    expect(output).toContain('no home directory');
  });

  it('should rotate nothing for --help or an argument it does not know', async () => {
    expect(await kit('rotate', '--help')).toBe(0);
    expect(output).toContain('Usage: kit verdict-key');
    expect(await kit('rotate', 'extra')).toBe(2);
    expect(await kit('--json')).toBe(2);
    expect(existsSync(keyHome())).toBe(false);
  });
});

describe('kit verdict-key from a declared agent host', () => {
  it.each([
    ['rotate', '--host', 'cursor'],
    ['--host', 'cursor', 'rotate'],
  ])('should refuse `%s %s %s` with exit 3 and create nothing', async (...argv) => {
    expect(await kit(...argv)).toBe(3);
    expect(output).toMatch(/^kit: HUMAN_ONLY/);
    expect(existsSync(keyHome())).toBe(false);
  });

  it('should refuse KIT_HOST, also when the command is called without the dispatcher', async () => {
    vi.stubEnv('KIT_HOST', 'claude-code');
    expect(await kit('rotate')).toBe(3);
    expect((await verdictKeyCommand.run(context(['rotate']))).exitCode).toBe(3);
    expect(existsSync(keyHome())).toBe(false);
  });

  it('should still show the key status', async () => {
    await kit('rotate');
    expect(await kit('--host', 'cursor')).toBe(0);
    expect(output).toContain('trusted: yes');
  });
});
