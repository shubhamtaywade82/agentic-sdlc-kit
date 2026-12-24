import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { generateConfig, type GeneratedConfig } from './config-generator.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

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
