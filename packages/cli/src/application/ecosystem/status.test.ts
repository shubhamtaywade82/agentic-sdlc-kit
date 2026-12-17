// packages/cli/src/application/ecosystem/status.test.ts
import { describe, expect, it } from 'vitest';
import { ECOSYSTEM_STATUS_SCHEMA_VERSION, EcosystemStatusSchema } from '@agentic-sdlc-kit/contracts';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildEcosystemStatus,
  formatEcosystemStatus,
  pathProbe,
  type EcosystemProbes,
  type RegisteredServer,
} from './status.js';

type Registry = { ok: true; servers: readonly RegisteredServer[] } | { ok: false; error: string };
type Extra = Partial<Pick<EcosystemProbes, 'packs' | 'codeIntelligence' | 'modSettings'>>;

/** Healthy defaults for the new probes: no pack, no provider, no mod. A test overrides only what it proves. */
const probes = (onPathNames: string[], registry: Registry, extra: Extra = {}): EcosystemProbes => ({
  onPath: async (name: string) => onPathNames.includes(name),
  registry: async () => registry,
  packs: async () => ({ ok: true, verified: [], problems: [] }),
  codeIntelligence: async () => ({ ok: true, links: [] }),
  modSettings: async () => ({ ok: true, settings: [] }),
  ...extra,
});
const servers = (...list: RegisteredServer[]): Registry => ({ ok: true, servers: list });
const input = (onPathNames: string[], registry: Registry) => ({
  kitVersion: '1.31.0',
  root: '/repo',
  probes: probes(onPathNames, registry),
});

describe('buildEcosystemStatus', () => {
  it('produces a strict ecosystem-status/1 document with the kit, memory and each registered server', async () => {
    const status = await buildEcosystemStatus(
      input(['agent-memory', 'mcp-a'], servers({ id: 'server-a', enabled: true, command: 'mcp-a' })),
    );
    expect(status.schemaVersion).toBe(ECOSYSTEM_STATUS_SCHEMA_VERSION);
    expect(EcosystemStatusSchema.parse(status)).toEqual(status);
    expect(status.components.map((c) => [c.id, c.present])).toEqual([
      ['agentic-sdlc-kit', true],
      ['agent-memory-kit', true],
      ['server-a', true],
      ['project-packs', false],
      ['code-intelligence', false],
      ['kit-bridge-mod', false],
    ]);
  });

  it('marks the memory kit missing when its launcher is not on PATH, with the reason', async () => {
    const status = await buildEcosystemStatus(input([], servers()));
    const memory = status.components.find((c) => c.id === 'agent-memory-kit');
    expect(memory).toMatchObject({ present: false, source: 'path' });
    expect(memory?.detail).toContain('not on PATH');
  });

  it('reports a registered server whose command is absent as missing, not linked', async () => {
    const status = await buildEcosystemStatus(input([], servers({ id: 'server-a', enabled: true, command: 'mcp-a' })));
    const server = status.components.find((c) => c.id === 'server-a');
    expect(server).toMatchObject({ present: false, source: 'user-registry' });
    expect(server?.detail).toContain('mcp-a is not on PATH');
  });

  it('skips disabled registry entries', async () => {
    const status = await buildEcosystemStatus(input(['mcp-a'], servers({ id: 'server-a', enabled: false, command: 'mcp-a' })));
    expect(status.components.some((c) => c.id === 'server-a')).toBe(false);
  });

  it('reports an unreadable registry as a missing component with the reason', async () => {
    const status = await buildEcosystemStatus(input([], { ok: false, error: 'cannot read user MCP registry' }));
    const registry = status.components.find((c) => c.id === 'mcp-registry');
    expect(registry).toMatchObject({ present: false, detail: 'cannot read user MCP registry' });
  });
});

describe('buildEcosystemStatus under failing probes', () => {
  const throwing = (message: string) => async () => {
    throw new Error(message);
  };

  it('reports a launcher whose PATH probe throws as missing, with the reason, and still builds the snapshot', async () => {
    const status = await buildEcosystemStatus({
      kitVersion: '1.31.0',
      root: '/repo',
      probes: { onPath: throwing('EIO: probe failed'), registry: async () => servers() },
    });
    const memory = status.components.find((c) => c.id === 'agent-memory-kit');
    expect(memory).toMatchObject({ present: false, source: 'path' });
    expect(memory?.detail).toContain('could not be checked: EIO: probe failed');
  });

  it('reports a registered server whose PATH probe throws as missing, not as a crash', async () => {
    const status = await buildEcosystemStatus({
      kitVersion: '1.31.0',
      root: '/repo',
      probes: {
        onPath: async (name: string) => {
          if (name === 'mcp-a') throw new Error('EACCES');
          return false;
        },
        registry: async () => servers({ id: 'server-a', enabled: true, command: 'mcp-a' }),
      },
    });
    expect(status.components.find((c) => c.id === 'server-a')).toMatchObject({ present: false });
  });

  it('reports a registry whose read throws as the mcp-registry missing component', async () => {
    const status = await buildEcosystemStatus({
      kitVersion: '1.31.0',
      root: '/repo',
      probes: { onPath: async () => true, registry: throwing('ENOENT while reading registry') },
    });
    expect(status.components.find((c) => c.id === 'mcp-registry')).toMatchObject({
      present: false,
      detail: expect.stringContaining('ENOENT while reading registry'),
    });
  });
});

describe('buildEcosystemStatus: packs, code intelligence and the kit-bridge mod', () => {
  const build = (extra: Extra = {}, registry: Registry = servers(), onPath: string[] = ['mcp-a']) =>
    buildEcosystemStatus({ kitVersion: '1.31.0', root: '/repo', probes: probes(onPath, registry, extra) });
  const component = (status: { components: readonly { id: string }[] }, id: string) =>
    status.components.find((c) => c.id === id);
  const links = [{ packId: 'ruby-rails', serverId: 'rfe' }];

  it('reports verified project packs as linked, with their ids', async () => {
    const status = await build({ packs: async () => ({ ok: true, verified: ['agentic-rails-pack'], problems: [] }) });
    expect(component(status, 'project-packs')).toMatchObject({ present: true, detail: 'verified: agentic-rails-pack' });
  });

  it('reports a modified pin as a problem that makes the packs missing, with the reason', async () => {
    const status = await build({
      packs: async () => ({ ok: true, verified: ['agentic-rails-pack'], problems: ['ruby-rails is modified'] }),
    });
    expect(component(status, 'project-packs')).toMatchObject({ present: false });
    expect(component(status, 'project-packs')?.detail).toContain('ruby-rails is modified');
  });

  it('reports no installed pack as missing', async () => {
    const status = await build();
    expect(component(status, 'project-packs')?.detail).toContain('no pack is installed');
  });

  it('reports an unreadable pack registry as missing, with the reason', async () => {
    const status = await build({ packs: async () => ({ ok: false, error: 'lock-invalid: bad json' }) });
    expect(component(status, 'project-packs')).toMatchObject({ present: false, detail: 'lock-invalid: bad json' });
  });

  it('reports a pack probe that throws as a failed read, not a crash', async () => {
    const status = await build({
      packs: async () => {
        throw new Error('EIO');
      },
    });
    expect(component(status, 'project-packs')).toMatchObject({ present: false, detail: 'cannot read pack registry: EIO' });
  });

  it('links code intelligence when the declared server is registered, enabled and on PATH', async () => {
    const status = await build(
      { codeIntelligence: async () => ({ ok: true, links }) },
      servers({ id: 'rfe', enabled: true, command: 'rfe-mcp' }),
      ['rfe-mcp'],
    );
    expect(component(status, 'code-intelligence')).toMatchObject({ present: true });
    expect(component(status, 'code-intelligence')?.detail).toContain('ruby-rails provider rfe');
  });

  it('names the provider server as missing when the declared server is not registered', async () => {
    const status = await build({ codeIntelligence: async () => ({ ok: true, links }) });
    expect(component(status, 'code-intelligence')).toMatchObject({ present: false });
    expect(component(status, 'code-intelligence')?.detail).toContain('names provider server rfe, which is not registered');
  });

  it('reports a registered provider whose command is not on PATH as missing', async () => {
    const status = await build(
      { codeIntelligence: async () => ({ ok: true, links }) },
      servers({ id: 'rfe', enabled: true, command: 'rfe-mcp' }),
      [],
    );
    expect(component(status, 'code-intelligence')?.detail).toContain('rfe-mcp is not on PATH');
  });

  it('reports no code intelligence when no detected pack declares a provider', async () => {
    const status = await build();
    expect(component(status, 'code-intelligence')).toMatchObject({ present: false });
    expect(component(status, 'code-intelligence')?.detail).toContain('no detected pack declares');
  });

  it('links kit-bridge when a settings file enables it, naming that file', async () => {
    const status = await build({
      modSettings: async () => ({ ok: true, settings: [{ source: '/repo/.claude/settings.json', enabled: true }] }),
    });
    expect(component(status, 'kit-bridge-mod')).toMatchObject({
      present: true,
      detail: 'enabled in /repo/.claude/settings.json',
    });
  });

  it('lets the more specific settings file win: a project disable overrides a user enable', async () => {
    const status = await build({
      modSettings: async () => ({
        ok: true,
        settings: [
          { source: 'project', enabled: false },
          { source: 'user', enabled: true },
        ],
      }),
    });
    expect(component(status, 'kit-bridge-mod')).toMatchObject({ present: false, detail: 'disabled in project' });
  });

  it('reports kit-bridge as missing when no settings file decides it', async () => {
    const status = await build({ modSettings: async () => ({ ok: true, settings: [{ source: 'user', enabled: undefined }] }) });
    expect(component(status, 'kit-bridge-mod')?.detail).toContain('not enabled in any Claude settings file');
  });

  it('treats an unreadable settings file as not enabled, with the reason', async () => {
    const status = await build({
      modSettings: async () => ({ ok: false, error: '/repo/.claude/settings.json is not valid JSON' }),
    });
    expect(component(status, 'kit-bridge-mod')).toMatchObject({ present: false });
    expect(component(status, 'kit-bridge-mod')?.detail).toContain('not valid JSON');
  });
});

describe('pathProbe', () => {
  it('finds an executable on PATH, and does not count a file without the execute bit', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-pathprobe-'));
    try {
      await fs.writeFile(path.join(dir, 'tool-exec'), '#!/bin/sh\n', { mode: 0o755 });
      await fs.writeFile(path.join(dir, 'tool-plain'), 'data\n', { mode: 0o644 });
      const probe = pathProbe({ PATH: dir });
      expect(await probe('tool-exec')).toBe(true);
      expect(await probe('tool-plain')).toBe(false);
      expect(await probe('tool-absent')).toBe(false);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('formatEcosystemStatus', () => {
  it('prints the header and one line per component', async () => {
    const status = await buildEcosystemStatus(input([], servers()));
    const lines = formatEcosystemStatus(status).split('\n');
    expect(lines[0]).toBe('NEMESIS ecosystem · kit 1.31.0');
    expect(lines.some((l) => l.includes('[missing] agent-memory-kit'))).toBe(true);
    expect(lines.some((l) => l.includes('[linked]  agentic-sdlc-kit'))).toBe(true);
  });
});
