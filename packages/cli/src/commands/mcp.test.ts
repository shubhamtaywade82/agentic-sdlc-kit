// `kit mcp servers` reads the registry and says what each server may do. It starts no process.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mcpCommand } from './mcp.js';
import type { CommandContext } from './types.js';

function ctx(argv: string[], cwd: string): CommandContext & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { argv, cwd, stdout: (s) => void out.push(s), stderr: (s) => void err.push(s), out, err };
}

let root: string;
const realXdgConfigHome = process.env.XDG_CONFIG_HOME;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-mcp-cmd-'));
  // The user registry lives under XDG_CONFIG_HOME; a developer's real one must not leak into these tests.
  process.env.XDG_CONFIG_HOME = path.join(root, 'xdg');
});
afterEach(async () => {
  if (realXdgConfigHome === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = realXdgConfigHome;
  await fs.rm(root, { recursive: true, force: true });
});

describe('kit mcp servers', () => {
  it('says so when no registry is present', async () => {
    const c = ctx(['servers'], root);
    expect((await mcpCommand.run(c)).exitCode).toBe(0);
    expect(c.out.join('')).toBe('No external MCP servers are configured.\n');
  });

  it('lists each grant with its capability, and marks the state-changing ones as needing approval', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.ai-kit', 'mcp-servers.json'),
      JSON.stringify({
        schemaVersion: 1,
        servers: [
          {
            id: 'fs',
            command: 'npx',
            tools: [
              { name: 'read_file', capability: 'repository.read' },
              { name: 'write_file', capability: 'repository.write' },
            ],
          },
        ],
      }),
    );
    const c = ctx(['servers'], root);
    expect((await mcpCommand.run(c)).exitCode).toBe(0);
    const text = c.out.join('');
    expect(text).toContain('fs  enabled  protocol=legacy  timeout=30000ms');
    expect(text).toMatch(/read_file\s+repository\.read\s+allowed/);
    expect(text).toMatch(/write_file\s+repository\.write\s+needs approval per call/);
  });

  it('exits 1 with the reason when the registry is invalid', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    await fs.writeFile(path.join(root, '.ai-kit', 'mcp-servers.json'), '{"schemaVersion": 2}');
    const c = ctx(['servers'], root);
    expect((await mcpCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('kit mcp servers:');
  });
});

describe('kit mcp init-rfe', () => {
  it('writes a registry that grants the read-only rfe tools and that kit mcp servers accepts', async () => {
    const c = ctx(['init-rfe'], root);
    expect((await mcpCommand.run(c)).exitCode).toBe(0);
    const listed = ctx(['servers'], root);
    expect((await mcpCommand.run(listed)).exitCode).toBe(0);
    expect(listed.out.join('')).toMatch(/rfe_get_changed_impact\s+repository\.read\s+allowed/);
  });

  it('refuses to overwrite an existing registry', async () => {
    await fs.mkdir(path.join(root, '.ai-kit'), { recursive: true });
    const file = path.join(root, '.ai-kit', 'mcp-servers.json');
    await fs.writeFile(file, '{"schemaVersion":1,"servers":[]}');
    const c = ctx(['init-rfe'], root);
    expect((await mcpCommand.run(c)).exitCode).toBe(1);
    expect(c.err.join('')).toContain('already exists');
    expect(await fs.readFile(file, 'utf8')).toBe('{"schemaVersion":1,"servers":[]}');
  });
});
