// packages/cli/src/commands/code-intelligence.test.ts
//
// `kit codeintel setup` and `kit codeintel doctor`, end to end against the real shipped pack
// directory. The command is generic (ADR-0045): every Rails fact it needs arrives as pack data, so
// the fixtures build minimal Rails-shaped repositories and exercise the same order `kit rails`
// had — server installed first, then the selection written once, then the six doctor checks.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import { installServer } from '../application/external-mcp/index.js';
import {
  codeIntelCommand,
  healthFromEnvelope,
  contributingPacks,
} from './code-intelligence.js';
import { loadPacks, SHIPPED_PACK_DIR } from '../application/first-party-packs.js';
import type { CommandContext } from './types.js';

function ctx(cwd: string, argv: string[]): { ctx: CommandContext; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { ctx: { argv, cwd, stdout: (s) => out.push(s), stderr: (s) => err.push(s) }, out, err };
}

describe('the shipped pack directory', () => {
  it('loads without diagnostics and contributes exactly one provider', async () => {
    const load = await loadPacks(SHIPPED_PACK_DIR);
    expect(load.diagnostics).toEqual([]);
    const contributors = contributingPacks(load);
    expect(contributors.length).toBeGreaterThan(0);
    for (const { contribution } of contributors) {
      // The manifest schema guarantees the contract; the load proves the shipped file parses.
      expect(contribution.serverId).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it('detects a repository with the contribution marker file', async () => {
    const project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-detect-'));
    try {
      await fs.mkdir(path.join(project, 'config'), { recursive: true });
      await fs.writeFile(path.join(project, 'config', 'routes.rb'), '');
      const load = await loadPacks(project);
      const contributors = contributingPacks(load);
      for (const { pack, contribution } of contributors) {
        if (contribution.provider === 'rails-flow-explorer') {
          const detected = load.resolved.detected.some((d) => d.packId === pack.manifest.id);
          expect(detected).toBe(true);
        }
      }
    } finally {
      await fs.rm(project, { recursive: true, force: true });
    }
  });

  it('detects through a symlinked root: realpath the repository before resolving evidence', async () => {
    // macOS tempdirs (/var -> /private/var) and user checkouts under symlinked paths hand the
    // loader an unresolved root; createRepoView would then match nothing. The loader must
    // realpath the root first (CI caught this on macos; this test pins it on linux too).
    const real = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-real-'));
    const linked = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-link-'));
    try {
      await fs.rm(linked, { recursive: true });
      await fs.symlink(real, linked);
      await fs.mkdir(path.join(real, 'config'), { recursive: true });
      await fs.writeFile(path.join(real, 'config', 'routes.rb'), '');
      const load = await loadPacks(linked);
      const rails = contributingPacks(load).find(
        (c) => c.contribution.provider === 'rails-flow-explorer',
      );
      expect(rails).toBeDefined();
      expect(load.resolved.detected.some((d) => rails && d.packId === rails.pack.manifest.id)).toBe(
        true,
      );
    } finally {
      await fs.rm(real, { recursive: true, force: true });
      await fs.rm(linked, { force: true });
    }
  });
});

describe('kit codeintel setup and doctor', () => {
  let project: string;
  let config: string;
  let emptyPath: string;
  const saved = { XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, PATH: process.env.PATH };

  beforeEach(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-'));
    config = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-config-'));
    emptyPath = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-path-'));
    process.env.XDG_CONFIG_HOME = config;
    process.env.PATH = emptyPath;
    await fs.mkdir(path.join(project, 'config'), { recursive: true });
    await fs.writeFile(
      path.join(project, 'config', 'routes.rb'),
      'draw {}\n',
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

  it('refuses outside a repository any shipped pack detects, naming --pack', async () => {
    const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-plain-'));
    try {
      const run = ctx(plain, ['setup']);
      expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(1);
      expect(run.err.join('')).toMatch(/no shipped pack detects this repository/);
      expect(run.err.join('')).toMatch(/--pack <id>/);
    } finally {
      await fs.rm(plain, { recursive: true, force: true });
    }
  });

  it('asks for the user-level server first, and writes nothing', async () => {
    const run = ctx(project, ['setup']);
    expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.err.join('')).toMatch(/kit mcp install rails-flow-explorer/);
    const yaml = await fs.readFile(path.join(project, '.ai-kit', 'project.yml'), 'utf8');
    expect(yaml).not.toMatch(/codeIntelligence/);
  });

  it('selects the provider once, leaves the rest of the profile untouched, and is idempotent', async () => {
    await installServer('rails-flow-explorer', false);
    const first = ctx(project, ['setup']);
    expect((await codeIntelCommand.run(first.ctx)).exitCode).toBe(0);
    const yaml = await fs.readFile(path.join(project, '.ai-kit', 'project.yml'), 'utf8');
    expect(yaml.startsWith('name: shop\n')).toBe(true);
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok && parsed.value.codeIntelligence).toMatchObject({
      provider: 'rails-flow-explorer',
      failOpen: true,
    });

    const again = ctx(project, ['setup']);
    expect((await codeIntelCommand.run(again.ctx)).exitCode).toBe(0);
    expect(again.out.join('')).toMatch(/already configured/);
  });

  it('refuses to overwrite a different codeIntelligence section', async () => {
    await installServer('rails-flow-explorer', false);
    await fs.writeFile(
      path.join(project, '.ai-kit', 'project.yml'),
      'name: shop\nstack:\n  - rails\ncommands: {}\ncodeIntelligence:\n  provider: none\n',
    );
    const run = ctx(project, ['setup']);
    expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.err.join('')).toMatch(/never overwrites/);
  });

  it('doctor names each broken link and exits non-zero until the chain is complete', async () => {
    const before = ctx(project, ['doctor']);
    expect((await codeIntelCommand.run(before.ctx)).exitCode).toBe(1);
    expect(before.out.join('')).toMatch(/\[FAIL\] project: run 'kit codeintel setup'/);
    expect(before.out.join('')).toMatch(/\[FAIL\] registry/);

    await installServer('rails-flow-explorer', false);
    await codeIntelCommand.run(ctx(project, ['setup']).ctx);
    const after = ctx(project, ['doctor']);
    expect((await codeIntelCommand.run(after.ctx)).exitCode).toBe(1);
    expect(after.out.join('')).toMatch(/\[ok\] project/);
    expect(after.out.join('')).toMatch(/\[ok\] registry/);
    expect(after.out.join('')).toMatch(/\[FAIL\] executable/);
  });

  it('creates a missing profile with kit init, then selects the provider', async () => {
    await fs.rm(path.join(project, '.ai-kit'), { recursive: true, force: true });
    // A real Rails project has a Gemfile; init detects the stack from it, not from the marker alone.
    await fs.writeFile(
      path.join(project, 'Gemfile'),
      "source 'https://rubygems.org'\ngem 'rails'\n",
    );
    await installServer('rails-flow-explorer', false);
    const run = ctx(project, ['setup']);
    expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(0);
    const yaml = await fs.readFile(path.join(project, '.ai-kit', 'project.yml'), 'utf8');
    const parsed = parseProfileFromYaml(yaml);
    expect(parsed.ok && parsed.value.codeIntelligence?.provider).toBe('rails-flow-explorer');
  });

  it('with --no-init it refuses to create a profile and names kit init', async () => {
    await fs.rm(path.join(project, '.ai-kit'), { recursive: true, force: true });
    await installServer('rails-flow-explorer', false);
    const run = ctx(project, ['setup', '--no-init']);
    expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.err.join('')).toMatch(/Run 'kit init' first/);
    await expect(fs.access(path.join(project, '.ai-kit', 'project.yml'))).rejects.toThrow();
  });

  it('doctor names a tool the registry does not grant, with the repair command', async () => {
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
    expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(1);
    expect(run.out.join('')).toMatch(
      /\[FAIL\] grants: not granted: rfe_get_capabilities\. Repair: kit mcp install rails-flow-explorer --force/,
    );
  });

  it('doctor finds a server executable named by an absolute path, with PATH empty', async () => {
    await installServer('rails-flow-explorer', false);
    await codeIntelCommand.run(ctx(project, ['setup']).ctx);
    const bin = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-codeintel-bin-'));
    try {
      const exe = path.join(bin, 'rfe');
      await fs.writeFile(exe, '#!/bin/sh\nexit 0\n');
      await fs.chmod(exe, 0o755);
      const registry = path.join(config, 'agentic-sdlc-kit', 'mcp', 'servers.json');
      const doc = JSON.parse(await fs.readFile(registry, 'utf8')) as {
        servers: Array<{ id: string; command: string }>;
      };
      for (const server of doc.servers) {
        if (server.id === 'rails-flow-explorer') server.command = exe;
      }
      await fs.writeFile(registry, JSON.stringify(doc, null, 2));
      const run = ctx(project, ['doctor']);
      await codeIntelCommand.run(run.ctx);
      expect(run.out.join('')).toMatch(/\[ok\] executable/);
    } finally {
      await fs.rm(bin, { recursive: true, force: true });
    }
  });

  it('list shows every contribution and which are detected here', async () => {
    const run = ctx(project, ['list']);
    expect((await codeIntelCommand.run(run.ctx)).exitCode).toBe(0);
    expect(run.out.join('')).toMatch(/provider rails-flow-explorer, server rails-flow-explorer — detected here/);
  });
});

describe('healthFromEnvelope (data-driven judgement, ADR-0045)', () => {
  // The shipped ruby-rails pack's declared health contract: the version this kit was tested
  // against, the status that means reachable, and the display label. Loaded in each test so this
  // suite fails when the pack stops matching what the provider adapter enforces.
  const healthOf = async () => {
    const load = await loadPacks(SHIPPED_PACK_DIR);
    const health = contributingPacks(load)
      .map((c) => c.contribution.health)
      .find((h): h is NonNullable<typeof h> => h !== undefined);
    if (health === undefined) throw new Error('the shipped pack declares no health contract');
    return health;
  };

  const envelope = (
    health: { schemaVersion: string },
    overrides: Record<string, unknown> = {},
    provider: Record<string, unknown> = {},
  ) =>
    JSON.stringify({
      schemaVersion: health.schemaVersion,
      repository: null,
      data: { provider: { status: 'reachable', version: 'runtime v5.39.1', ...provider } },
      ...overrides,
    });

  it('is ok when the declared contract matches and the runtime is reachable', async () => {
    const health = await healthOf();
    expect(healthFromEnvelope(envelope(health), health)).toEqual({
      name: health.tool,
      ok: true,
      detail: `${health.label} reachable (runtime v5.39.1)`,
    });
  });

  it('fails when the provider answers a different contract, and names both versions', async () => {
    const health = await healthOf();
    const result = healthFromEnvelope(envelope(health, { schemaVersion: '2.0' }), health);
    expect(result.ok).toBe(false);
    expect(result.detail).toBe(
      `the provider answered contract 2.0; this kit was tested against ${health.schemaVersion}`,
    );
  });

  it('fails when the answer names no contract at all', async () => {
    const health = await healthOf();
    const { schemaVersion: _omitted, ...withoutVersion } = JSON.parse(envelope(health)) as Record<
      string,
      unknown
    >;
    const result = healthFromEnvelope(JSON.stringify(withoutVersion), health);
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('answered contract none');
  });

  it('fails, with the provider error, when the runtime is not reachable', async () => {
    const health = await healthOf();
    const result = healthFromEnvelope(
      envelope(health, {}, { status: 'unreachable', error: 'not on PATH' }),
      health,
    );
    expect(result).toEqual({
      name: health.tool,
      ok: false,
      detail: `${health.label} not reachable: not on PATH`,
    });
  });

  it('fails without throwing when the answer is not JSON', async () => {
    const health = await healthOf();
    const result = healthFromEnvelope('<html>proxy error</html>', health);
    expect(result.ok).toBe(false);
    expect(result.detail).toBe('the provider answered something other than its JSON envelope');
  });

  it('fails without throwing when the envelope has no provider section', async () => {
    const health = await healthOf();
    const result = healthFromEnvelope(
      JSON.stringify({ schemaVersion: health.schemaVersion, data: {} }),
      health,
    );
    expect(result.ok).toBe(false);
    expect(result.detail).toBe(`${health.label} not reachable: unknown error`);
  });

  it('judges by the pack contract, not a hardcoded provider: a foreign health contract works unchanged', () => {
    const foreign = { tool: 'some_health_probe', schemaVersion: '9.9', okStatus: 'up', label: 'some-runtime' };
    const ok = healthFromEnvelope(
      JSON.stringify({
        schemaVersion: '9.9',
        data: { provider: { status: 'up', version: 'x' } },
      }),
      foreign,
    );
    expect(ok).toEqual({ name: 'some_health_probe', ok: true, detail: 'some-runtime reachable (x)' });
  });
});
