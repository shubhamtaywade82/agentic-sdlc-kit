import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import { installServer } from '../application/external-mcp/index.js';
import { railsCommand } from './rails.js';
import type { CommandContext } from './types.js';

function ctx(cwd: string, argv: string[]): { ctx: CommandContext; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { ctx: { argv, cwd, stdout: (s) => out.push(s), stderr: (s) => err.push(s) }, out, err };
}

describe('kit rails setup and doctor', () => {
  let project: string;
  let config: string;
  let emptyPath: string;
  const saved = { XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, PATH: process.env.PATH };

  beforeEach(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-'));
    config = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-config-'));
    emptyPath = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-path-'));
    process.env.XDG_CONFIG_HOME = config;
    process.env.PATH = emptyPath;
    await fs.mkdir(path.join(project, 'config'), { recursive: true });
    await fs.writeFile(
      path.join(project, 'config', 'routes.rb'),
      'Rails.application.routes.draw {}\n',
    );
    await fs.mkdir(path.join(project, '.ai-kit'), { recursive: true });
    await fs.writeFile(
      path.join(project, '.ai-kit', 'project.yml'),
      'name: shop\nstack:\n  - rails\ncommands: {}\n',
    );
  });

  afterEach(async () => {
    process.env.XDG_CONFIG_HOME = saved.XDG_CONFIG_HOME;
    process.env.PATH = saved.PATH;
    for (const dir of [project, config, emptyPath])
      await fs.rm(dir, { recursive: true, force: true });
  });

  it('refuses outside a Rails application', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-plain-'));
    try {
      const run = ctx(plain, ['setup']);
      expect((await railsCommand.run(run.ctx)).exitCode).toBe(1);
      expect(run.err.join('')).toMatch(/not a Rails application/);
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });

  it('asks for the user-level server first, and writes nothing', async () => {
    const run = ctx(project, ['setup']);
    expect((await railsCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.err.join('')).toMatch(/kit mcp install rails-flow-explorer/);
    const yaml = await fs.readFile(path.join(project, '.ai-kit', 'project.yml'), 'utf8');
    expect(yaml).not.toMatch(/codeIntelligence/);
  });

  it('selects the provider once, leaves the rest of the profile untouched, and is idempotent', async () => {
    await installServer('rails-flow-explorer', false);
    const first = ctx(project, ['setup']);
    expect((await railsCommand.run(first.ctx)).exitCode).toBe(0);
    const yaml = await fs.readFile(path.join(project, '.ai-kit', 'project.yml'), 'utf8');
    expect(yaml.startsWith('name: shop\n')).toBe(true);
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok && parsed.value.codeIntelligence).toMatchObject({
      provider: 'rails-flow-explorer',
      failOpen: true,
    });

    const again = ctx(project, ['setup']);
    expect((await railsCommand.run(again.ctx)).exitCode).toBe(0);
    expect(again.out.join('')).toMatch(/already configured/);
  });

  it('refuses to overwrite a different codeIntelligence section', async () => {
    await installServer('rails-flow-explorer', false);
    await fs.writeFile(
      path.join(project, '.ai-kit', 'project.yml'),
      'name: shop\nstack:\n  - rails\ncommands: {}\ncodeIntelligence:\n  provider: none\n',
    );
    const run = ctx(project, ['setup']);
    expect((await railsCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.err.join('')).toMatch(/never overwrites/);
  });

  it('doctor names each broken link and exits non-zero until the chain is complete', async () => {
    const before = ctx(project, ['doctor']);
    expect((await railsCommand.run(before.ctx)).exitCode).toBe(1);
    expect(before.out.join('')).toMatch(/\[FAIL\] project: run 'kit rails setup'/);
    expect(before.out.join('')).toMatch(/\[FAIL\] registry/);

    await installServer('rails-flow-explorer', false);
    await railsCommand.run(ctx(project, ['setup']).ctx);
    const after = ctx(project, ['doctor']);
    expect((await railsCommand.run(after.ctx)).exitCode).toBe(1);
    expect(after.out.join('')).toMatch(/\[ok\] project/);
    expect(after.out.join('')).toMatch(/\[ok\] registry/);
    expect(after.out.join('')).toMatch(/\[FAIL\] executable/);
  });

  it('creates a missing profile with kit init, then selects the provider', async () => {
    await fs.rm(path.join(project, '.ai-kit'), { recursive: true, force: true });
    // A real Rails project has a Gemfile; init detects the stack from it, not from routes.rb alone.
    await fs.writeFile(
      path.join(project, 'Gemfile'),
      "source 'https://rubygems.org'\ngem 'rails'\n",
    );
    await installServer('rails-flow-explorer', false);
    const run = ctx(project, ['setup']);
    expect((await railsCommand.run(run.ctx)).exitCode).toBe(0);
    const yaml = await fs.readFile(path.join(project, '.ai-kit', 'project.yml'), 'utf8');
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok && parsed.value.codeIntelligence?.provider).toBe('rails-flow-explorer');
  });

  it('with --no-init it refuses to create a profile and names kit init', async () => {
    await fs.rm(path.join(project, '.ai-kit'), { recursive: true, force: true });
    await installServer('rails-flow-explorer', false);
    const run = ctx(project, ['setup', '--no-init']);
    expect((await railsCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.err.join('')).toMatch(/Run 'kit init' first/);
    await expect(fs.access(path.join(project, '.ai-kit', 'project.yml'))).rejects.toThrow();
  });

  it('doctor names an RFE tool the registry does not grant, with the repair command', async () => {
    await installServer('rails-flow-explorer', false);
    const registry = path.join(config, 'agentic-sdlc-kit', 'mcp', 'servers.json');
    const doc = JSON.parse(await fs.readFile(registry, 'utf8')) as {
      servers: Array<{ id: string; tools: Array<{ name: string }> }>;
    };
    for (const server of doc.servers) {
      if (server.id === 'rails-flow-explorer') {
        server.tools = server.tools.filter((t) => t.name !== 'rfe_get_capabilities');
      }
    }
    await fs.writeFile(registry, JSON.stringify(doc, null, 2));
    const run = ctx(project, ['doctor']);
    expect((await railsCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.out.join('')).toMatch(
      /\[FAIL\] grants: not granted: rfe_get_capabilities\. Repair: kit mcp install rails-flow-explorer --force/,
    );
  });
});
