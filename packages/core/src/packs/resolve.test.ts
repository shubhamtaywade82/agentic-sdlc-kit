import { stringify } from 'yaml';
import { describe, expect, it } from 'vitest';
import { StackPackManifestSchema } from '@agentic-sdlc-kit/contracts';
import type { RepoView } from './evidence.js';
import { loadPackSet, type PackSource } from './load.js';
import { resolvePacks, type ResolvedPacks } from './resolve.js';

const KIT = '1.19.0';

/** An in-memory repository: a set of file paths with their text. Directories exist when a path lies under them. */
function repoOf(files: Record<string, string>): RepoView {
  const paths = Object.keys(files);
  return {
    exists: async (rel) => paths.some((p) => p === rel || p.startsWith(`${rel}/`)),
    readText: async (rel) => files[rel],
  };
}

/** A pack that detects its own stack when `<id>.marker` exists, unless `extra` overrides the fields. */
function pack(id: string, extra: Record<string, unknown> = {}): PackSource {
  const manifest = {
    schemaVersion: 1,
    id,
    name: id,
    description: id,
    version: '1.0.0',
    stacks: [`${id}-stack`],
    kitCompatibility: '>=1.0.0 <2.0.0',
    detection: [{ stack: `${id}-stack`, requires: { exists: `${id}.marker` } }],
    ...extra,
  };
  return { dirName: id, source: `packs/${id}/pack.yml`, text: stringify(manifest) };
}

async function resolveFor(
  sources: PackSource[],
  files: Record<string, string>,
): Promise<ResolvedPacks> {
  const loaded = loadPackSet(sources, KIT);
  expect(loaded.diagnostics).toEqual([]);
  return resolvePacks(loaded.packs, repoOf(files));
}

const ids = (r: ResolvedPacks): string[] => r.detected.map((d) => d.packId);

describe('resolvePacks: detection', () => {
  it('detects a pack whose evidence holds and not one whose evidence is absent', async () => {
    const r = await resolveFor([pack('alpha'), pack('beta')], { 'alpha.marker': '' });
    expect(ids(r)).toEqual(['alpha']);
    expect(r.detected[0]?.stacks).toEqual(['alpha-stack']);
  });

  it('reports each stack whose detection holds, once, in declaration order', async () => {
    const detection = [
      { stack: 'alpha-stack', requires: { exists: 'a.marker' } },
      { stack: 'alpha-extra', requires: { exists: 'x.marker' } },
      { stack: 'alpha-stack', requires: { exists: 'b.marker' } },
    ];
    const r = await resolveFor(
      [pack('alpha', { stacks: ['alpha-stack', 'alpha-extra'], detection })],
      { 'a.marker': '', 'x.marker': '', 'b.marker': '' },
    );
    expect(r.detected[0]?.stacks).toEqual(['alpha-stack', 'alpha-extra']);
  });

  it('evaluates tools only for live packs, and reports the ones whose evidence holds', async () => {
    const tools = [{ id: 'vitest', requires: { exists: 'vitest.config.ts' } }];
    const r = await resolveFor([pack('alpha', { tools })], {
      'alpha.marker': '',
      'vitest.config.ts': '',
    });
    expect(r.detected[0]?.tools).toEqual(['vitest']);
  });
});

describe('resolvePacks: supersession', () => {
  it('removes a superseded stack when the superseding pack is live', async () => {
    const r = await resolveFor([pack('alpha'), pack('beta', { supersedes: ['alpha-stack'] })], {
      'alpha.marker': '',
      'beta.marker': '',
    });
    expect(ids(r)).toEqual(['beta']);
    expect(r.suppressed).toEqual([{ stack: 'alpha-stack', owner: 'alpha', supersededBy: 'beta' }]);
  });

  it('leaves the superseded stack in place when the superseding pack is not detected', async () => {
    const r = await resolveFor([pack('alpha'), pack('beta', { supersedes: ['alpha-stack'] })], {
      'alpha.marker': '',
    });
    expect(ids(r)).toEqual(['alpha']);
    expect(r.suppressed).toEqual([]);
  });

  it('keeps the stacks of a partly superseded pack that survive, and keeps the pack live', async () => {
    const detection = [
      { stack: 'alpha-stack', requires: { exists: 'a.marker' } },
      { stack: 'alpha-extra', requires: { exists: 'x.marker' } },
    ];
    const r = await resolveFor(
      [
        pack('alpha', { stacks: ['alpha-stack', 'alpha-extra'], detection }),
        pack('beta', { supersedes: ['alpha-stack'] }),
      ],
      { 'a.marker': '', 'x.marker': '', 'beta.marker': '' },
    );
    expect(r.detected.find((d) => d.packId === 'alpha')?.stacks).toEqual(['alpha-extra']);
  });

  it('processes a chain superseder-first, so a suppressed superseder cannot suppress further', async () => {
    // r supersedes p's stack; p supersedes q's stack. With r live, p is suppressed, so p's claim on q fails.
    const r = await resolveFor(
      [pack('q'), pack('p', { supersedes: ['q-stack'] }), pack('r', { supersedes: ['p-stack'] })],
      { 'q.marker': '', 'p.marker': '', 'r.marker': '' },
    );
    expect(ids(r)).toEqual(['q', 'r']);
    expect(r.suppressed).toEqual([{ stack: 'p-stack', owner: 'p', supersededBy: 'r' }]);
  });

  it('refuses to resolve a supersession cycle that bypassed the loader', async () => {
    const manifest = (id: string, supersedes: string[]) =>
      StackPackManifestSchema.parse({
        schemaVersion: 1,
        id,
        name: id,
        description: id,
        version: '1.0.0',
        stacks: [`${id}-stack`],
        kitCompatibility: '>=1.0.0',
        supersedes,
      });
    const packs = [
      { source: 'a', manifest: manifest('alpha', ['beta-stack']) },
      { source: 'b', manifest: manifest('beta', ['alpha-stack']) },
    ];
    await expect(resolvePacks(packs, repoOf({}))).rejects.toThrow(/supersession cycle/);
  });
});

describe('resolvePacks: commands', () => {
  const tools = [{ id: 'vitest', requires: { exists: 'vitest.config.ts' } }];
  const commands = {
    test: [{ when: 'vitest', argv: ['vitest', 'run'] }, { argv: ['node', '--test'] }],
  };

  it('takes the first applicable command per step, so a present tool wins over the fallback', async () => {
    const withTool = await resolveFor([pack('alpha', { tools, commands })], {
      'alpha.marker': '',
      'vitest.config.ts': '',
    });
    expect(withTool.commands.test).toEqual([{ packId: 'alpha', argv: ['vitest', 'run'] }]);

    const withoutTool = await resolveFor([pack('alpha', { tools, commands })], {
      'alpha.marker': '',
    });
    expect(withoutTool.commands.test).toEqual([{ packId: 'alpha', argv: ['node', '--test'] }]);
  });

  it('contributes nothing for a pack that is not detected', async () => {
    const build = { build: [{ argv: ['make'] }] };
    const r = await resolveFor([pack('beta', { commands: build })], {});
    expect(r.commands.build).toEqual([]);
  });

  it('runs only the primary stack, the first in composition order, whatever the input order', async () => {
    const alpha = pack('alpha', { order: 200, commands: { test: [{ argv: ['alpha-test'] }] } });
    const beta = pack('beta', { order: 100, commands: { test: [{ argv: ['beta-test'] }] } });
    const r = await resolveFor([alpha, beta], { 'alpha.marker': '', 'beta.marker': '' });
    expect(r.stacks).toEqual(['beta-stack', 'alpha-stack']);
    expect(r.commands.test).toEqual([{ packId: 'beta', argv: ['beta-test'] }]);
  });

  it('gives a step with no applicable command no contribution, and leaves other steps alone', async () => {
    const r = await resolveFor([pack('alpha', { commands: { build: [{ argv: ['make'] }] } })], {
      'alpha.marker': '',
    });
    expect(r.commands.test).toEqual([]);
    expect(r.commands.build).toEqual([{ packId: 'alpha', argv: ['make'] }]);
  });
});
