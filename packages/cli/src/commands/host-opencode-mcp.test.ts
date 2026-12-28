// packages/cli/src/commands/host-opencode-mcp.test.ts
//
// `kit host install opencode` registers the kit MCP server under mcp.servers in the user-scope
// opencode.json and in the project opencode.json, merging config the user already has.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hostCommand } from './host.js';
import { resolveKitMcp } from './host-mcp.js';
import type { CommandContext } from './types.js';

let tmp: string;
let home: string;
let proj: string;
let originalPath: string | undefined;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-oc-mcp-'));
  home = path.join(tmp, 'home');
  proj = path.join(tmp, 'proj');
  const bin = path.join(tmp, 'bin');
  await fs.mkdir(home, { recursive: true });
  await fs.mkdir(proj, { recursive: true });
  await fs.mkdir(bin, { recursive: true });
  await fs.writeFile(path.join(bin, 'kit'), '#!/bin/sh\nexit 0\n');
  await fs.chmod(path.join(bin, 'kit'), 0o755);
  originalPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${originalPath ?? ''}`;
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

const readJson = async (file: string): Promise<Record<string, unknown>> =>
  JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>;

const mcpServers = (doc: Record<string, unknown>): Record<string, unknown> =>
  (doc['mcp'] as { servers: Record<string, unknown> }).servers;

/** The OpenCode-shaped entry the CLI resolves from the test PATH. */
function expectedKitEntry(): Record<string, unknown> {
  const { entry } = resolveKitMcp(process.env);
  if (entry === null) throw new Error('test PATH must contain kit');
  return {
    type: 'local',
    command: [entry.command, ...entry.args],
    ...(Object.keys(entry.env).length > 0 ? { environment: entry.env } : {}),
  };
}

const userConfigPath = (): string => path.join(home, '.config/opencode/opencode.json');

const writeJson = async (file: string, value: unknown): Promise<void> => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value));
};

describe('kit host install opencode MCP registration', () => {
  it('merges mcp.servers.kit into user-scope opencode.json and keeps unrelated config', async () => {
    const existing = {
      $schema: 'https://opencode.ai/config.json',
      model: 'opencode/test',
      mcp: { servers: { other: { type: 'remote', url: 'https://example.invalid/mcp' } } },
    };
    await writeJson(userConfigPath(), existing);
    const r = await run('install', 'opencode', '--scope', 'user');
    expect(r.exitCode).toBe(0);
    const doc = await readJson(userConfigPath());
    expect(doc['$schema']).toBe(existing.$schema);
    expect(doc['model']).toBe(existing.model);
    expect(mcpServers(doc)['other']).toEqual(existing.mcp.servers.other);
    expect(mcpServers(doc)['kit']).toEqual(expectedKitEntry());
  });

  it('writes mcp.servers.kit into project opencode.json without touching the user config', async () => {
    const r = await run('install', 'opencode', '--scope', 'project');
    expect(r.exitCode).toBe(0);
    expect(mcpServers(await readJson(path.join(proj, 'opencode.json')))['kit']).toEqual(expectedKitEntry());
    await expect(fs.access(userConfigPath())).rejects.toThrow();
  });

  it('refuses to replace an edited user-scope kit entry unless --force', async () => {
    await writeJson(userConfigPath(), {
      mcp: { servers: { kit: { type: 'local', command: ['/opt/mine/kit', 'mcp'] } } },
    });
    const refused = await run('install', 'opencode', '--scope', 'user');
    expect(refused.exitCode).toBe(1);
    expect(refused.out).toContain('refused');
    const forced = await run('install', 'opencode', '--scope', 'user', '--force');
    expect(forced.exitCode).toBe(0);
    expect(mcpServers(await readJson(userConfigPath()))['kit']).toEqual(expectedKitEntry());
  });

  it('documents the OpenCode MCP entry at user and project scope', async () => {
    const root = fileURLToPath(new URL('../../../../', import.meta.url));
    const guide = await fs.readFile(path.join(root, 'docs/guides/linking-the-ecosystem.md'), 'utf8');
    const hosts = await fs.readFile(path.join(root, 'docs/HOST_INTEGRATIONS.md'), 'utf8');
    expect(guide).toContain('`opencode.json` (project) and `~/.config/opencode/opencode.json` (user)');
    expect(hosts).toContain('user `~/.config/opencode/opencode.json`; project `opencode.json`');
  });
});
