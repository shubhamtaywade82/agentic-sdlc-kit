import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installServer, listRegistry, removeServer } from './registry-commands.js';
import { loadUserRegistry, userRegistryPath } from './user-registry.js';

describe('user-level MCP registry', () => {
  let home: string;
  let location: { env: NodeJS.ProcessEnv; home: string };

  beforeEach(async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-registry-'));
    location = { env: {}, home };
  });

  afterEach(async () => {
    await fs.rm(home, { recursive: true, force: true });
  });

  it('places the registry under XDG_CONFIG_HOME, or under ~/.config', () => {
    expect(userRegistryPath({ env: { XDG_CONFIG_HOME: '/xdg' }, home: '/home/u' })).toBe(
      path.join('/xdg', 'agentic-sdlc-kit', 'mcp', 'servers.json'),
    );
    expect(userRegistryPath({ env: {}, home: '/home/u' })).toBe(
      path.join('/home/u', '.config', 'agentic-sdlc-kit', 'mcp', 'servers.json'),
    );
  });

  it('installs a catalog server once, reports a repeat, and refuses a changed definition without --force', async () => {
    const first = await installServer('rails-flow-explorer', false, location);
    expect(first.exitCode).toBe(0);
    const loaded = await loadUserRegistry(location);
    expect(loaded.ok && loaded.config.servers.map((s) => s.id)).toEqual(['rails-flow-explorer']);

    const repeat = await installServer('rails-flow-explorer', false, location);
    expect(repeat).toMatchObject({ exitCode: 0 });
    expect(repeat.stdout).toMatch(/already installed/);

    const file = userRegistryPath(location);
    const edited = JSON.parse(await fs.readFile(file, 'utf8')) as {
      servers: Array<{ command: string }>;
    };
    edited.servers[0]!.command = '/usr/local/bin/other-rfe';
    await fs.writeFile(file, JSON.stringify(edited));
    expect((await installServer('rails-flow-explorer', false, location)).exitCode).toBe(1);
    expect((await installServer('rails-flow-explorer', true, location)).exitCode).toBe(0);
  });

  it('removes a server, refuses to remove an unknown one, and refuses unknown catalog names', async () => {
    await installServer('rails-flow-explorer', false, location);
    expect((await removeServer('rails-flow-explorer', location)).exitCode).toBe(0);
    expect((await removeServer('rails-flow-explorer', location)).exitCode).toBe(1);
    expect((await installServer('no-such-server', false, location)).exitCode).toBe(1);
  });

  it('lists the registry without printing environment values or endpoints', async () => {
    process.env.KIT_REGISTRY_CANARY = 'canary-value-do-not-print';
    try {
      await installServer('rails-flow-explorer', false, location);
      const listed = await listRegistry(location);
      expect(listed.stdout).toMatch(/rails-flow-explorer/);
      expect(listed.stdout).not.toMatch(/canary-value-do-not-print/);
      const stored = await fs.readFile(userRegistryPath(location), 'utf8');
      expect(stored).not.toMatch(/canary-value-do-not-print/);
    } finally {
      delete process.env.KIT_REGISTRY_CANARY;
    }
  });
});
