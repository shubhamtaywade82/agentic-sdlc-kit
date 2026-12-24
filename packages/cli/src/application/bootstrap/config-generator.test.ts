import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigWriteError, generateConfig, type GeneratedConfig } from './config-generator.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function outsideDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kit-config-outside-'));
  dirs.push(dir);
  return dir;
}

function scanOf(fields: Partial<RepositoryScan>): RepositoryScan {
  const root = mkdtempSync(path.join(tmpdir(), 'kit-config-'));
  dirs.push(root);
  return {
    root,
    detectedStacks: [],
    packageManagers: [],
    entryPoints: [],
    testFrameworks: [],
    hasMigrations: false,
    hasCi: false,
    agentInstructionFiles: [],
    git: { isRepo: false, branch: '', dirty: false, headSha: '' },
    ...fields,
  };
}

function written(file: string): GeneratedConfig {
  return JSON.parse(readFileSync(file, 'utf8')) as GeneratedConfig;
}

describe('generateConfig', () => {
  it('requires the checks kit init derives, and allows only their programs', async () => {
    const scan = scanOf({
      detectedStacks: ['ruby-rails'],
      packageManagers: ['bundler'],
      testFrameworks: ['rspec'],
      lintTools: ['rubocop'],
    });
    const result = await generateConfig(scan, { mode: 'warn', force: false });
    expect(result.written).toBe(true);
    const config = written(result.path);
    expect(config.evidence.required).toEqual(['test', 'lint']);
    expect(config.evidence.commands.test).toEqual([['bundle', 'exec', 'rspec']]);
    expect(config.firewall.allowProcesses).toEqual(['git', 'bundle']);
  });

  it('keeps only scripts the package declares and leaves build out', async () => {
    const scan = scanOf({
      detectedStacks: ['node-typescript'],
      packageManagers: ['pnpm'],
      packageScripts: ['test', 'build'],
    });
    const config = written((await generateConfig(scan, { mode: 'enforce', force: false })).path);
    expect(config.evidence.required).toEqual(['test']);
    expect(config.evidence.gateMode).toBe('enforce');
  });

  it('requires nothing when no stack is detected', async () => {
    const config = written((await generateConfig(scanOf({}), { mode: 'warn', force: false })).path);
    expect(config.evidence.required).toEqual([]);
    expect(config.firewall.allowProcesses).toEqual(['git']);
  });

  it('does not overwrite an existing config', async () => {
    const scan = scanOf({});
    const configPath = path.join(scan.root, '.agentic-mods', 'config.json');
    mkdirSync(path.dirname(configPath), { recursive: true });
    writeFileSync(configPath, '{}\n');
    expect((await generateConfig(scan, { mode: 'warn', force: false })).written).toBe(false);
    expect(readFileSync(configPath, 'utf8')).toBe('{}\n');
  });

  it('writes nothing on a dry run', async () => {
    const scan = scanOf({});
    const result = await generateConfig(scan, { mode: 'warn', force: true, dryRun: true });
    expect(result.written).toBe(false);
    expect(() => readFileSync(result.path)).toThrow();
  });
});

describe('generateConfig never writes through a link', () => {
  it('refuses a symlinked .agentic-mods directory', async () => {
    const scan = scanOf({});
    const outside = outsideDir();
    symlinkSync(outside, path.join(scan.root, '.agentic-mods'), 'dir');
    await expect(generateConfig(scan, { mode: 'warn', force: false })).rejects.toThrow(
      /symbolic link/,
    );
    expect(existsSync(path.join(outside, 'config.json'))).toBe(false);
  });

  it('refuses a dangling .agentic-mods symlink, creating nothing', async () => {
    const scan = scanOf({});
    const target = path.join(outsideDir(), 'created');
    symlinkSync(target, path.join(scan.root, '.agentic-mods'), 'dir');
    await expect(generateConfig(scan, { mode: 'warn', force: false })).rejects.toThrow(
      /symbolic link/,
    );
    expect(existsSync(target)).toBe(false);
  });

  it('refuses a config.json symlink to an existing file, even with force', async () => {
    const scan = scanOf({});
    const victim = path.join(outsideDir(), 'victim.txt');
    writeFileSync(victim, 'keep me');
    mkdirSync(path.join(scan.root, '.agentic-mods'));
    symlinkSync(victim, path.join(scan.root, '.agentic-mods', 'config.json'));
    await expect(generateConfig(scan, { mode: 'warn', force: true })).rejects.toThrow(
      /symbolic link/,
    );
    expect(readFileSync(victim, 'utf8')).toBe('keep me');
  });

  it('refuses a dangling config.json symlink, creating nothing', async () => {
    const scan = scanOf({});
    const created = path.join(outsideDir(), 'created.json');
    mkdirSync(path.join(scan.root, '.agentic-mods'));
    symlinkSync(created, path.join(scan.root, '.agentic-mods', 'config.json'));
    await expect(generateConfig(scan, { mode: 'warn', force: false })).rejects.toThrow(
      /symbolic link/,
    );
    expect(existsSync(created)).toBe(false);
  });

  it('names the path when .agentic-mods is a regular file, instead of a raw error', async () => {
    const scan = scanOf({});
    writeFileSync(path.join(scan.root, '.agentic-mods'), 'not a directory');
    const writing = generateConfig(scan, { mode: 'warn', force: false });
    await expect(writing).rejects.toThrow(ConfigWriteError);
    await expect(writing).rejects.toThrow(/\.agentic-mods\/config\.json: ENOTDIR/);
  });
});
