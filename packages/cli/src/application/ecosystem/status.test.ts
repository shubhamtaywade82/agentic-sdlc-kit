// packages/cli/src/application/ecosystem/status.test.ts
import { describe, expect, it } from 'vitest';
import { ECOSYSTEM_STATUS_SCHEMA_VERSION, EcosystemStatusSchema } from '@agentic-sdlc-kit/contracts';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildEcosystemStatus, formatEcosystemStatus, pathProbe, type RegisteredServer } from './status.js';

type Registry = { ok: true; servers: readonly RegisteredServer[] } | { ok: false; error: string };

const probes = (onPathNames: string[], registry: Registry) => ({
  onPath: async (name: string) => onPathNames.includes(name),
  registry: async () => registry,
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
