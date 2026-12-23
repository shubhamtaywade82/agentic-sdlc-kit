// packages/cli/src/commands/host-claude-mcp.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hostCommand } from './host.js';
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
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-host-claude-mcp-'));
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
const mcpPath = () => path.join(proj, '.mcp.json');
const exists = (p: string) =>
  fs.stat(p).then(
    () => true,
    () => false,
  );
type McpDoc = { mcpServers: Record<string, Record<string, unknown>> };
const readMcp = async () => JSON.parse(await fs.readFile(mcpPath(), 'utf8')) as McpDoc;

describe('kit host install claude-code: project .mcp.json', () => {
  it('at project scope writes the kit server and keeps the servers the team already configured', async () => {
    await fs.writeFile(
      mcpPath(),
      JSON.stringify({ mcpServers: { github: { command: 'gh-mcp' } } }),
    );
    const r = await run('install', 'claude-code', '--scope', 'project', '--no-guard');
    expect(r.exitCode).toBe(0);
    const doc = await readMcp();
    expect(doc.mcpServers.github).toEqual({ command: 'gh-mcp' });
    expect(doc.mcpServers.kit).toMatchObject({ command: path.join(bin, 'kit'), args: ['mcp'] });
  });

  it('at user scope leaves the project .mcp.json alone', async () => {
    const r = await run('install', 'claude-code', '--no-guard');
    expect(r.exitCode).toBe(0);
    expect(await exists(mcpPath())).toBe(false);
  });

  it('is idempotent at project scope', async () => {
    await run('install', 'claude-code', '--scope', 'project', '--no-guard');
    const second = await run('install', 'claude-code', '--scope', 'project', '--no-guard');
    expect(second.out).toMatch(/unchanged\s+claude-code\s+\S*\.mcp\.json/);
  });
});
