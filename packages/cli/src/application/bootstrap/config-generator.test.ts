import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateConfig } from './config-generator.js';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('generateConfig', () => {
  it('generates Rails config', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-config-'));
    dirs.push(dir);
    writeFileSync(path.join(dir, 'Gemfile'), "gem 'rails'\n");
    const result = await generateConfig(dir, { mode: 'warn', force: false });
    expect(result.written).toBe(true);
    const config = JSON.parse(readFileSync(result.path, 'utf8')) as { evidence: { commands: Record<string, string[][]> } };
    expect(config.evidence.commands.test).toEqual([['bundle', 'exec', 'rspec']]);
  });

  it('does not overwrite existing config', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-config-'));
    dirs.push(dir);
    const configPath = path.join(dir, '.agentic-mods', 'config.json');
    mkdirSync(path.dirname(configPath), { recursive: true });
    writeFileSync(configPath, '{}\n');
    const result = await generateConfig(dir, { mode: 'warn', force: false });
    expect(result.written).toBe(false);
    expect(readFileSync(configPath, 'utf8')).toBe('{}\n');
  });

  it('dry run makes no changes', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'kit-config-'));
    dirs.push(dir);
    const result = await generateConfig(dir, { mode: 'warn', force: false, dryRun: true });
    expect(result.written).toBe(false);
  });
});
