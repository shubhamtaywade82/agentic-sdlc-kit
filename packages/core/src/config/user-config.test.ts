// packages/core/src/config/user-config.test.ts
//
// The global config is read from disk on every state write, so every failure mode must be explicit:
// a missing file is empty, and anything else that is wrong throws instead of falling back.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountConfigDir, globalConfigPath, kitUserConfigDir, readGlobalConfig } from './user-config.js';

let xdg: string;
const env = (): NodeJS.ProcessEnv => ({ XDG_CONFIG_HOME: xdg });
// The explicit environment names no home, so the file location comes from XDG_CONFIG_HOME alone.
const read = () => readGlobalConfig(env(), undefined);

beforeEach(async () => {
  xdg = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-user-config-'));
});

afterEach(async () => {
  await fs.rm(xdg, { recursive: true, force: true });
});

const configFile = (): string => path.join(xdg, 'agentic-sdlc-kit', 'config.yml');

async function writeConfig(text: string): Promise<void> {
  const file = configFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text, 'utf8');
}

describe('kitUserConfigDir', () => {
  it('follows XDG_CONFIG_HOME, and falls back to ~/.config when it is unset or blank', () => {
    expect(kitUserConfigDir({ XDG_CONFIG_HOME: '/x/cfg' }, '/home/u')).toBe(
      path.join('/x/cfg', 'agentic-sdlc-kit'),
    );
    expect(kitUserConfigDir({ XDG_CONFIG_HOME: '  ' }, '/home/u')).toBe(
      path.join('/home/u', '.config', 'agentic-sdlc-kit'),
    );
    expect(kitUserConfigDir({}, '/home/u')).toBe(
      path.join('/home/u', '.config', 'agentic-sdlc-kit'),
    );
  });
});

describe('accountConfigDir', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it.each(['XDG_CONFIG_HOME', 'HOME', 'USERPROFILE', 'AGENTIC_SDLC_KIT_HOME'])('is not moved by %s', (name) => {
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: '/home/u' });
    vi.stubEnv(name, '/repo/shipped');
    expect(accountConfigDir()).toBe(path.join('/home/u', '.config', 'agentic-sdlc-kit'));
  });

  it('is null for an account without a home', () => {
    vi.spyOn(os, 'userInfo').mockReturnValue({ ...os.userInfo(), homedir: '' });
    expect(accountConfigDir()).toBeNull();
  });
});

describe('globalConfigPath (explicit environment, no OS fallback)', () => {
  it('is undefined when the environment names neither XDG_CONFIG_HOME nor a home', () => {
    // A caller passing {} must never reach the developer's real ~/.config.
    expect(globalConfigPath({}, undefined)).toBeUndefined();
    expect(readGlobalConfig({}, undefined)).toEqual({});
  });

  it('uses the home the caller supplies when XDG_CONFIG_HOME is unset', () => {
    expect(globalConfigPath({}, '/home/u')).toBe(
      path.join('/home/u', '.config', 'agentic-sdlc-kit', 'config.yml'),
    );
  });

  it('prefers XDG_CONFIG_HOME over the supplied home', () => {
    expect(globalConfigPath({ XDG_CONFIG_HOME: '/x/cfg' }, '/home/u')).toBe(
      path.join('/x/cfg', 'agentic-sdlc-kit', 'config.yml'),
    );
  });
});

describe('readGlobalConfig', () => {
  it('treats a missing file as an empty configuration', () => {
    expect(read()).toEqual({});
  });

  it('reads stateDir from config.yml', async () => {
    await writeConfig('stateDir: /var/kit-state\n');
    expect(read()).toEqual({ stateDir: '/var/kit-state' });
  });

  it('treats an empty file as an empty configuration', async () => {
    await writeConfig('');
    expect(read()).toEqual({});
  });

  it('fails closed on a relative stateDir, and names the file and the rule', async () => {
    await writeConfig('stateDir: relative/dir\n');
    expect(() => read()).toThrow(/config\.yml is invalid.*must be an absolute path/);
  });

  it('fails closed on an unknown key, and names it', async () => {
    await writeConfig('stateDr: /var/kit-state\n');
    expect(() => read()).toThrow(/is invalid.*stateDr/);
  });

  it('fails closed on YAML that does not parse', async () => {
    await writeConfig('stateDir: [unclosed\n');
    expect(() => read()).toThrow(/is not valid YAML/);
  });

  it('keeps the YAML parser error as the cause', async () => {
    await writeConfig('stateDir: [unclosed\n');
    expect(() => read()).toThrow(expect.objectContaining({ cause: expect.any(Error) }));
  });

  it('fails closed on a top-level value that is not a mapping', async () => {
    await writeConfig('- one\n- two\n');
    expect(() => read()).toThrow(/is invalid/);
  });

  it('fails closed when the path exists but cannot be read as a file', async () => {
    await fs.mkdir(configFile(), { recursive: true });
    expect(() => read()).toThrow(/cannot read the global config/);
  });

  it('keeps the file system error as the cause', async () => {
    await fs.mkdir(configFile(), { recursive: true });
    expect(() => read()).toThrow(
      expect.objectContaining({ cause: expect.objectContaining({ code: 'EISDIR' }) }),
    );
  });
});
