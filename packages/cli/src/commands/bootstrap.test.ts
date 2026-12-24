// packages/cli/src/commands/bootstrap.test.ts
//
// Dispatcher-level tests for the human-only setup commands: bootstrap, config init and mod-profile.
// Each test gets a scratch HOME, a scratch repository and a stub `claude` first on PATH that logs its
// argv, so nothing reaches the real host, the real home or a real plugin.
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os, { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDispatcher } from '../application/dispatcher.js';

const READ_ONLY_CALLS = ['plugin marketplace list --json', 'plugin list --json'];

interface Sandbox {
  readonly home: string;
  readonly repo: string;
  readonly outside: string;
  readonly log: string;
}

let sandbox: Sandbox;
const made: string[] = [];

function scratch(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

/** A `claude` stand-in that logs every call and answers the two list commands the setup reads. */
function stubClaude(bin: string, marketplace: string, log: string): void {
  const script = [
    '#!/bin/sh',
    `echo "$*" >> '${log}'`,
    'case "$*" in',
    `  "plugin marketplace list --json") echo '[{"name":"agentic-mods","installLocation":"${marketplace}"}]' ;;`,
    `  "plugin list --json") echo '[{"id":"sdlc-guard@agentic-mods","enabled":false}]' ;;`,
    'esac',
    'exit 0',
    '',
  ].join('\n');
  writeFileSync(path.join(bin, 'claude'), script);
  chmodSync(path.join(bin, 'claude'), 0o755);
}

beforeEach(() => {
  const home = scratch('kit-setup-home-');
  const bin = scratch('kit-setup-bin-');
  const marketplace = scratch('kit-setup-mkt-');
  mkdirSync(path.join(marketplace, 'presets'));
  writeFileSync(
    path.join(marketplace, 'presets', 'essential.json'),
    JSON.stringify({ mods: ['sdlc-guard', 'secret-guard'] }),
  );
  const log = path.join(scratch('kit-setup-log-'), 'claude.log');
  stubClaude(bin, marketplace, log);
  sandbox = { home, repo: scratch('kit-setup-repo-'), outside: scratch('kit-setup-out-'), log };
  vi.stubEnv('HOME', home);
  vi.stubEnv('PATH', `${bin}${path.delimiter}${process.env['PATH'] ?? ''}`);
  for (const name of ['KIT_HOST', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_HOME']) {
    vi.stubEnv(name, '');
  }
  expect(os.homedir()).toBe(home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Outcome {
  readonly exitCode: number;
  readonly message: string | undefined;
  readonly out: string;
  readonly err: string;
}

async function kit(argv: string[], cwd: string = sandbox.repo): Promise<Outcome> {
  const out: string[] = [];
  const err: string[] = [];
  const result = await createDispatcher().dispatch({
    argv,
    cwd,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
  });
  return {
    exitCode: result.exitCode,
    message: result.message,
    out: out.join(''),
    err: err.join(''),
  };
}

/** Every `claude` call the stub recorded, in order. */
function calls(): string[] {
  if (!existsSync(sandbox.log)) return [];
  return readFileSync(sandbox.log, 'utf8')
    .split('\n')
    .filter((line) => line !== '');
}

function seedConfig(mode: 'warn' | 'enforce'): string {
  const dir = path.join(sandbox.repo, '.agentic-mods');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'config.json');
  writeFileSync(file, JSON.stringify({ evidence: { gateMode: mode } }));
  return file;
}

const hasConfigIn = (dir: string): boolean => existsSync(path.join(dir, '.agentic-mods'));

describe('kit bootstrap', () => {
  it('takes the host as a positional argument, for a human run', async () => {
    const result = await kit(['bootstrap', 'claude-code', '--dry-run', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(0);
    expect(result.out).toContain('Host:     claude-code');
    expect(result.out).toContain(
      'Install:  kit host install claude-code, at user scope (outside the repository)',
    );
  });

  it('refuses --host, which declares an agent, with exit 3 and no spawn', async () => {
    const result = await kit([
      'bootstrap',
      '--host',
      'claude-code',
      '--dry-run',
      '--dir',
      sandbox.repo,
    ]);
    expect(result.exitCode).toBe(3);
    expect(calls()).toEqual([]);
  });

  it('refuses a run declared by KIT_HOST with exit 3 and no spawn', async () => {
    vi.stubEnv('KIT_HOST', 'claude-code');
    const result = await kit(['bootstrap', 'claude-code', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(3);
    expect(calls()).toEqual([]);
  });

  it('spawns only list commands on a dry run, and writes nothing', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await kit(['bootstrap', '--dry-run', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(0);
    expect(calls().every((call) => READ_ONLY_CALLS.includes(call))).toBe(true);
    expect(hasConfigIn(sandbox.repo)).toBe(false);
  });

  it('lists the mods a dry run would install and enable', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await kit(['bootstrap', '--dry-run', '--dir', sandbox.repo]);
    expect(result.out).toContain('would install: secret-guard@agentic-mods');
    expect(result.out).toContain('would enable:  sdlc-guard@agentic-mods');
  });

  it.each<[string, string[], string]>([
    ['a mistyped flag', ['--dryrun'], 'unknown argument: --dryrun'],
    ['--mode=enforce', ['--mode=enforce'], 'unknown argument: --mode=enforce'],
    ['an extra argument', ['claude-code', 'extra'], 'unexpected argument: extra'],
    ['--mode with no value', ['--mode'], '--mode needs a value'],
  ])('refuses %s before anything runs or writes', async (_label, extra, reason) => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await kit(['bootstrap', ...extra, '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toBe(`kit bootstrap: ${reason}\n`);
    expect(result.message).toBeUndefined();
    expect(calls()).toEqual([]);
    expect(hasConfigIn(sandbox.repo)).toBe(false);
  });

  it('refuses an unknown host before anything is written', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    const result = await kit(['bootstrap', 'claud-code', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain("unknown host 'claud-code'");
    expect(calls()).toEqual([]);
    expect(hasConfigIn(sandbox.repo)).toBe(false);
  });

  it('names the positional form when the host cannot be detected', async () => {
    const result = await kit(['bootstrap', '--dry-run', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('kit bootstrap <host>');
  });

  it('refuses a symlinked .agentic-mods before any mod is installed', async () => {
    vi.stubEnv('CLAUDECODE', '1');
    symlinkSync(sandbox.outside, path.join(sandbox.repo, '.agentic-mods'), 'dir');
    const result = await kit(['bootstrap', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('symbolic link');
    expect(calls()).toEqual([]);
    expect(existsSync(path.join(sandbox.outside, 'config.json'))).toBe(false);
  });

  it('says in HELP that host install writes at user scope', async () => {
    const result = await kit(['bootstrap', '--help']);
    expect(result.exitCode).toBe(0);
    expect(result.out).toContain('user scope');
    expect(result.out).toMatch(/Usage: kit bootstrap \[<host>\]/);
  });
});

describe('kit config init', () => {
  it.each<[string, (repo: string) => string[]]>([
    ['--mode=enforce', () => ['--mode=enforce']],
    ['--dir=<path>', (repo) => [`--dir=${repo}`]],
    ['a mistyped flag', () => ['--forse']],
    ['an extra argument', () => ['extra']],
  ])('refuses %s without writing a config', async (_label, flagsFor) => {
    const result = await kit(['config', 'init', ...flagsFor(sandbox.repo)], sandbox.outside);
    expect(result.exitCode).toBe(1);
    expect(result.message).toBeUndefined();
    expect(hasConfigIn(sandbox.outside)).toBe(false);
    expect(hasConfigIn(sandbox.repo)).toBe(false);
  });

  it('refuses --mode with no value and keeps the existing enforce config', async () => {
    const file = seedConfig('enforce');
    const result = await kit(['config', 'init', '--dir', sandbox.repo, '--mode', '--force']);
    expect(result.exitCode).toBe(1);
    expect(readFileSync(file, 'utf8')).toContain('"gateMode":"enforce"');
  });

  it('refuses a declared agent with exit 3, and lets plain kit config through', async () => {
    vi.stubEnv('KIT_HOST', 'claude-code');
    expect((await kit(['config', 'init', '--dir', sandbox.repo])).exitCode).toBe(3);
    expect((await kit(['config', 'init', '--dir', sandbox.repo, '--host', 'codex'])).exitCode).toBe(
      3,
    );
    expect((await kit(['config', '--dir', sandbox.repo])).exitCode).toBe(1);
  });

  it('refuses a symlinked .agentic-mods and writes nothing through it', async () => {
    symlinkSync(sandbox.outside, path.join(sandbox.repo, '.agentic-mods'), 'dir');
    const result = await kit(['config', 'init', '--dir', sandbox.repo]);
    expect(result.exitCode).toBe(1);
    expect(result.err).toContain('symbolic link');
    expect(existsSync(path.join(sandbox.outside, 'config.json'))).toBe(false);
  });

  it('writes the config for a human run', async () => {
    const result = await kit(['config', 'init', '--dir', sandbox.repo, '--mode', 'enforce']);
    expect(result.exitCode).toBe(0);
    const written = readFileSync(path.join(sandbox.repo, '.agentic-mods', 'config.json'), 'utf8');
    expect(JSON.parse(written).evidence.gateMode).toBe('enforce');
  });
});

describe('kit mod-profile', () => {
  it.each<[string, string[]]>([
    ['a mistyped flag', ['essential', '--dryrun']],
    ['an extra argument', ['essential', 'extra']],
    ['an unknown flag', ['essential', '--force']],
    ['no preset', ['--dry-run']],
  ])('refuses %s before any spawn', async (_label, argv) => {
    const result = await kit(['mod-profile', ...argv]);
    expect(result.exitCode).toBe(1);
    expect(result.message).toBeUndefined();
    expect(calls()).toEqual([]);
  });

  it('spawns only list commands on a dry run', async () => {
    const result = await kit(['mod-profile', 'essential', '--dry-run']);
    expect(result.exitCode).toBe(0);
    expect(calls().every((call) => READ_ONLY_CALLS.includes(call))).toBe(true);
  });

  it('refuses a declared agent with exit 3 and no spawn', async () => {
    const result = await kit(['mod-profile', 'essential', '--host', 'codex']);
    expect(result.exitCode).toBe(3);
    expect(calls()).toEqual([]);
  });

  it('installs and enables the preset for a human run', async () => {
    const result = await kit(['mod-profile', 'essential']);
    expect(result.exitCode).toBe(0);
    expect(calls()).toContain('plugin install secret-guard@agentic-mods');
    expect(calls()).toContain('plugin enable sdlc-guard@agentic-mods');
  });
});
