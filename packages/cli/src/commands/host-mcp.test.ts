// packages/cli/src/commands/host-mcp.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hostCommand } from './host.js';
import { resolveKitMcp } from './host-mcp.js';
import type { CommandContext } from './types.js';

let tmp: string;
let bin: string;
let proj: string;
let home: string;
const originalPath = process.env.PATH;

async function stub(dir: string, name: string): Promise<void> {
  const file = path.join(dir, name);
  await fs.writeFile(file, '#!/bin/sh\nexit 0\n');
  await fs.chmod(file, 0o755);
}

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-host-mcp-'));
  bin = path.join(tmp, 'bin');
  proj = path.join(tmp, 'proj');
  home = path.join(tmp, 'home');
  for (const d of [bin, proj, home]) await fs.mkdir(d, { recursive: true });
  for (const name of ['kit', 'rfe-mcp', 'node', 'rails-ai-context']) await stub(bin, name);
  process.env.PATH = bin;
});
afterEach(async () => {
  process.env.PATH = originalPath;
  await fs.rm(tmp, { recursive: true, force: true });
});

const run = async (...argv: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const ctx: CommandContext = {
    argv: [...argv, '--home', home, '--dir', proj],
    cwd: tmp,
    stdout: (s) => void out.push(s),
    stderr: (s) => void err.push(s),
  };
  const r = await hostCommand.run(ctx);
  return { ...r, out: out.join('\n'), err: err.join('\n') };
};
const mcpPath = () => path.join(proj, '.cursor', 'mcp.json');
type McpDoc = { mcpServers: Record<string, Record<string, unknown>> };
const readMcp = async () => JSON.parse(await fs.readFile(mcpPath(), 'utf8')) as McpDoc;
const writeMcp = async (doc: unknown) => {
  await fs.mkdir(path.dirname(mcpPath()), { recursive: true });
  await fs.writeFile(mcpPath(), typeof doc === 'string' ? doc : JSON.stringify(doc, null, 2));
};
const exists = (p: string) =>
  fs.stat(p).then(
    () => true,
    () => false,
  );

describe('resolveKitMcp', () => {
  it('names the kit by absolute path and puts the runtime directories first on its PATH, de-duplicated', () => {
    const { entry, missing } = resolveKitMcp({ PATH: bin });
    expect(entry).toEqual({
      command: path.join(bin, 'kit'),
      args: ['mcp'],
      env: { PATH: [bin, '/usr/local/bin', '/usr/bin', '/bin'].join(path.delimiter) },
    });
    expect(missing).toEqual([]);
  });

  it('carries XDG_CONFIG_HOME through, because the kit reads its registry from there', () => {
    expect(
      resolveKitMcp({ PATH: bin, XDG_CONFIG_HOME: '/custom/config' }).entry?.env.XDG_CONFIG_HOME,
    ).toBe('/custom/config');
  });

  it('returns no entry when kit is not on PATH, and names every missing runtime command', () => {
    expect(resolveKitMcp({ PATH: path.join(tmp, 'absent') })).toEqual({
      entry: null,
      missing: ['rfe-mcp', 'node', 'rails-ai-context'],
    });
  });
});

describe('kit host install cursor: .cursor/mcp.json', () => {
  it('writes the kit server and keeps the other servers the user already configured', async () => {
    await writeMcp({ mcpServers: { other: { command: 'other-server' } } });
    const r = await run('install', 'cursor');
    expect(r.exitCode).toBe(0);
    const doc = await readMcp();
    expect(doc.mcpServers.other).toEqual({ command: 'other-server' });
    expect(doc.mcpServers.kit).toMatchObject({ command: path.join(bin, 'kit'), args: ['mcp'] });
    expect(await exists(path.join(proj, '.cursor', 'rules', 'sdlc.mdc'))).toBe(true);
  });

  it('is idempotent: a second install reports the MCP config unchanged', async () => {
    await run('install', 'cursor');
    const second = await run('install', 'cursor');
    expect(second.exitCode).toBe(0);
    expect(second.out).toMatch(/unchanged\s+cursor\s+\S*\.cursor\/mcp\.json/);
  });

  it('refuses to replace an edited kit entry without --force, and replaces it with --force', async () => {
    await writeMcp({ mcpServers: { kit: { command: '/old/kit', args: [], env: {} } } });
    const refused = await run('install', 'cursor');
    expect(refused.exitCode).toBe(1);
    expect(refused.out).toContain('mcpServers.kit differs from the kit entry');
    expect((await readMcp()).mcpServers.kit.command).toBe('/old/kit');

    const forced = await run('install', 'cursor', '--force');
    expect(forced.exitCode).toBe(0);
    expect((await readMcp()).mcpServers.kit.command).toBe(path.join(bin, 'kit'));
  });

  it('refuses a config that is not a JSON object and leaves the file untouched', async () => {
    await writeMcp('{ not json');
    const r = await run('install', 'cursor', '--force');
    expect(r.exitCode).toBe(1);
    expect(r.out).toContain('not a JSON object');
    expect(await fs.readFile(mcpPath(), 'utf8')).toBe('{ not json');
  });

  it('dry-run plans the MCP config without writing it', async () => {
    const r = await run('install', 'cursor', '--dry-run');
    expect(r.out).toMatch(/created\s+cursor\s+\S*\.cursor\/mcp\.json/);
    expect(await exists(mcpPath())).toBe(false);
  });

  it('with kit missing from PATH, still writes the rules and tells the user why the MCP config is absent', async () => {
    process.env.PATH = path.join(tmp, 'absent');
    const r = await run('install', 'cursor');
    expect(r.exitCode).toBe(0);
    expect(r.err).toContain("'kit' is not on PATH");
    expect(await exists(mcpPath())).toBe(false);
    expect(await exists(path.join(proj, '.cursor', 'rules', 'sdlc.mdc'))).toBe(true);
  });
});

describe('kit host install agy & gemini MCP config', () => {
  it('writes kit into agy and gemini MCP configs while preserving existing keys and servers', async () => {
    const cliMcp = path.join(home, '.gemini/antigravity-cli/mcp_config.json');
    const geminiSettings = path.join(home, '.gemini/settings.json');
    await fs.mkdir(path.dirname(cliMcp), { recursive: true });
    await fs.writeFile(cliMcp, JSON.stringify({ mcpServers: { taskview: { command: 'tv' } } }));
    await fs.writeFile(
      geminiSettings,
      JSON.stringify({
        general: { previewFeatures: true },
        mcpServers: { other: { command: 'o' } },
      }),
    );

    const agyRes = await run('install', 'agy');
    expect(agyRes.exitCode).toBe(0);
    const cliDoc = JSON.parse(await fs.readFile(cliMcp, 'utf8')) as McpDoc;
    expect(cliDoc.mcpServers.taskview).toEqual({ command: 'tv' });
    expect(cliDoc.mcpServers.kit).toMatchObject({ command: path.join(bin, 'kit'), args: ['mcp'] });
    const cfgDoc = JSON.parse(
      await fs.readFile(path.join(home, '.gemini/config/mcp_config.json'), 'utf8'),
    ) as McpDoc;
    expect(cfgDoc.mcpServers.kit).toMatchObject({ command: path.join(bin, 'kit'), args: ['mcp'] });

    const gemRes = await run('install', 'gemini');
    expect(gemRes.exitCode).toBe(0);
    const gemDoc = JSON.parse(await fs.readFile(geminiSettings, 'utf8')) as McpDoc & {
      general: Record<string, unknown>;
    };
    expect(gemDoc.general).toEqual({ previewFeatures: true });
    expect(gemDoc.mcpServers.other).toEqual({ command: 'o' });
    expect(gemDoc.mcpServers.kit).toMatchObject({ command: path.join(bin, 'kit'), args: ['mcp'] });
  });
});
