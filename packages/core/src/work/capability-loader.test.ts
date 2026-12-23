// packages/core/src/work/capability-loader.test.ts

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { CapabilityDescriptor } from '@agentic-sdlc-kit/contracts';
import {
  loadCapabilities,
  loadCapabilitiesFromDirectory,
  loadCapabilitiesFromFile,
} from './capability-loader.js';

const COMMITTED_CAPABILITIES = fileURLToPath(
  new URL('../../../../capabilities/', import.meta.url),
);

function descriptor(id: string, overrides: Partial<CapabilityDescriptor> = {}): CapabilityDescriptor {
  return {
    schemaVersion: 1,
    id,
    version: '1.0.0',
    kind: 'skill',
    description: `${id} skill`,
    intent: { workKinds: [], taskTypes: [] },
    stack: { stacks: [], requires: [] },
    io: { inputs: [], outputs: [] },
    permissions: {
      filesystemRead: ['repository'],
      filesystemWrite: ['none'],
      processExecution: false,
      networkAccess: false,
    },
    trust: 'reviewed',
    evidence: { required: [], limitations: [] },
    available: true,
    ...overrides,
  };
}

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-capabilities-'));
  tempDirs.push(dir);
  return dir;
}

async function writeCapabilities(dir: string, file: string, capabilities: unknown[]): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, file), JSON.stringify({ schemaVersion: 1, capabilities }));
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe('loadCapabilitiesFromDirectory', () => {
  it('loads every committed descriptor without schema errors', async () => {
    const result = await loadCapabilitiesFromDirectory(COMMITTED_CAPABILITIES);

    expect(result.errors).toEqual([]);
    expect(result.descriptors.length).toBeGreaterThan(300);
    const ids = new Set(result.descriptors.map((d) => d.id));
    expect(ids.has('kit/verify')).toBe(true);
    expect(ids.has('ecosystem/agent-memory-kit')).toBe(true);
  });

  it('publishes granular descriptors for all three skill packs', async () => {
    const result = await loadCapabilitiesFromDirectory(COMMITTED_CAPABILITIES);
    const packs = [
      ['agentic-rails-pack', 90],
      ['node-agent-skills', 200],
      ['react-agent-skills', 120],
    ] as const;

    for (const [pack, minimum] of packs) {
      const own = result.descriptors.filter((d) => d.id.startsWith(`${pack}/`));
      expect(own.length).toBeGreaterThanOrEqual(minimum);
      expect(own.every((d) => d.kind === 'skill')).toBe(true);
      expect(own.every((d) => d.stack.requires.includes(pack))).toBe(true);
      expect(own.every((d) => d.intent.workKinds.length > 0)).toBe(true);
    }
  });

  it('reports a broken file without dropping the valid ones', async () => {
    const dir = await tempDir();
    await writeCapabilities(dir, 'good.json', [descriptor('test/good')]);
    await fs.writeFile(path.join(dir, 'bad.json'), '{ not json');
    await fs.writeFile(
      path.join(dir, 'invalid.json'),
      JSON.stringify({ schemaVersion: 1, capabilities: [{ id: '' }] }),
    );

    const result = await loadCapabilitiesFromDirectory(dir);

    expect(result.descriptors.map((d) => d.id)).toEqual(['test/good']);
    expect(result.errors).toHaveLength(2);
  });
});

describe('loadCapabilities', () => {
  it('prefers a project-local descriptor over the global one with the same id', async () => {
    const project = await tempDir();
    const home = await tempDir();
    await writeCapabilities(path.join(project, 'capabilities'), 'local.json', [
      descriptor('shared/cap', { description: 'project local' }),
    ]);
    await writeCapabilities(path.join(home, '.agentic-sdlc-kit', 'capabilities'), 'global.json', [
      descriptor('shared/cap', { description: 'global' }),
      descriptor('only/global'),
    ]);

    const result = await loadCapabilities(project, home);

    expect(result.errors).toEqual([]);
    expect(result.descriptors).toHaveLength(2);
    expect(result.descriptors.find((d) => d.id === 'shared/cap')?.description).toBe('project local');
    expect(result.descriptors.some((d) => d.id === 'only/global')).toBe(true);
  });
});

describe('loadCapabilitiesFromFile', () => {
  it('injects the top-level schemaVersion into each descriptor', async () => {
    const dir = await tempDir();
    const file = path.join(dir, 'caps.json');
    const { schemaVersion: _omit, ...withoutVersion } = descriptor('test/injected');
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, capabilities: [withoutVersion] }));

    const result = await loadCapabilitiesFromFile(file);

    expect(result.errors).toEqual([]);
    expect(result.descriptors[0]?.schemaVersion).toBe(1);
  });

  it('reports a missing capabilities array', async () => {
    const dir = await tempDir();
    const file = path.join(dir, 'empty.json');
    await fs.writeFile(file, JSON.stringify({ schemaVersion: 1 }));

    const result = await loadCapabilitiesFromFile(file);

    expect(result.descriptors).toEqual([]);
    expect(result.errors[0]).toContain('missing "capabilities" array');
  });
});
