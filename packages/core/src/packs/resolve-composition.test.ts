import { stringify } from 'yaml';
import { describe, expect, it } from 'vitest';
import type { RepoView } from './evidence.js';
import { loadPackSet, type PackSource } from './load.js';
import { resolvePacks, type ResolvedPacks } from './resolve.js';

const KIT = '1.19.0';

function repoOf(files: Record<string, string>): RepoView {
  const paths = Object.keys(files);
  return {
    exists: async (rel) => paths.some((p) => p === rel || p.startsWith(`${rel}/`)),
    readText: async (rel) => files[rel],
  };
}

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

describe('resolvePacks: primaryCommands', () => {
  it('uses the primary-only subset for the primary stack', async () => {
    const alpha = pack('alpha', {
      commands: { test: [{ argv: ['a-test'] }], lint: [{ argv: ['a-lint'] }] },
      primaryCommands: { test: [{ argv: ['a-test'] }] },
    });
    const r = await resolveFor([alpha], { 'alpha.marker': '' });
    expect(r.commands.test).toEqual([{ packId: 'alpha', argv: ['a-test'] }]);
    expect(r.commands.lint).toEqual([]);
  });

  it('falls back to commands when no primary subset is declared', async () => {
    const alpha = pack('alpha', { commands: { lint: [{ argv: ['a-lint'] }] } });
    const r = await resolveFor([alpha], { 'alpha.marker': '' });
    expect(r.commands.lint).toEqual([{ packId: 'alpha', argv: ['a-lint'] }]);
  });
});

describe('resolvePacks: exclusive tools', () => {
  const nodeTest = { id: 'node-test', requires: { exists: 'node.marker' }, exclusive: true };
  const commands = {
    test: [{ when: 'node-test', argv: ['node', '--test'] }, { argv: ['pnpm', 'test'] }],
    lint: [{ argv: ['pnpm', 'lint'] }],
  };

  it('restricts the primary pack to the commands the exclusive tool gates', async () => {
    const r = await resolveFor([pack('alpha', { tools: [nodeTest], commands })], {
      'alpha.marker': '',
      'node.marker': '',
    });
    expect(r.commands.test).toEqual([{ packId: 'alpha', argv: ['node', '--test'] }]);
    expect(r.commands.lint).toEqual([]);
  });

  it('leaves the full commands in place when the exclusive tool does not hold', async () => {
    const r = await resolveFor([pack('alpha', { tools: [nodeTest], commands })], {
      'alpha.marker': '',
    });
    expect(r.commands.test).toEqual([{ packId: 'alpha', argv: ['pnpm', 'test'] }]);
    expect(r.commands.lint).toEqual([{ packId: 'alpha', argv: ['pnpm', 'lint'] }]);
  });
});

describe('resolvePacks: composing stacks', () => {
  const rails = {
    order: 20,
    composes: true,
    tools: [
      { id: 'rspec', requires: { exists: '.rspec' } },
      { id: 'minitest', requires: { exists: 'test/test_helper.rb' } },
    ],
    commands: {
      test: [
        { when: 'rspec', argv: ['bundle', 'exec', 'rspec'] },
        { when: 'minitest', argv: ['bin/rails', 'test'] },
      ],
      lint: [{ argv: ['bundle', 'exec', 'rubocop'] }],
    },
  };

  it('runs its first applicable command, then the first other stack’s commands, step by step', async () => {
    const node = pack('node', {
      order: 12,
      commands: {
        test: [{ argv: ['pnpm', 'test'] }],
        typecheck: [{ argv: ['pnpm', 'typecheck'] }],
      },
    });
    const r = await resolveFor([pack('rails', rails), node], {
      'rails.marker': '',
      'node.marker': '',
      '.rspec': '',
    });
    expect(r.commands.test).toEqual([
      { packId: 'rails', argv: ['bundle', 'exec', 'rspec'] },
      { packId: 'node', argv: ['pnpm', 'test'] },
    ]);
    expect(r.commands.lint).toEqual([{ packId: 'rails', argv: ['bundle', 'exec', 'rubocop'] }]);
    expect(r.commands.typecheck).toEqual([{ packId: 'node', argv: ['pnpm', 'typecheck'] }]);
  });

  it('picks the companion as the first other live stack, even when the composing pack sorts first', async () => {
    const node = pack('node', { order: 12, commands: { test: [{ argv: ['pnpm', 'test'] }] } });
    const r = await resolveFor([pack('rails', { ...rails, order: 5 }), node], {
      'rails.marker': '',
      'node.marker': '',
      '.rspec': '',
    });
    expect(r.commands.test.map((c) => c.packId)).toEqual(['rails', 'node']);
  });

  it('uses the first applicable command of the composing pack when its framework is minitest only', async () => {
    const r = await resolveFor([pack('rails', rails)], {
      'rails.marker': '',
      'test/test_helper.rb': '',
    });
    expect(r.commands.test).toEqual([{ packId: 'rails', argv: ['bin/rails', 'test'] }]);
  });

  it('drops the companion entries its exclusive tool gates, keeping its ordinary commands', async () => {
    const nodeTest = { id: 'node-test', requires: { exists: 'node.marker' }, exclusive: true };
    const node = pack('node', {
      order: 12,
      tools: [nodeTest],
      primaryCommands: { test: [{ when: 'node-test', argv: ['node', '--test'] }] },
      commands: {
        test: [{ when: 'node-test', argv: ['node', '--test'] }, { argv: ['pnpm', 'test'] }],
        lint: [{ argv: ['pnpm', 'lint'] }],
      },
    });
    const r = await resolveFor([pack('rails', rails), node], {
      'rails.marker': '',
      'node.marker': '',
      '.rspec': '',
    });
    expect(r.commands.test.map((c) => c.argv)).toEqual([
      ['bundle', 'exec', 'rspec'],
      ['pnpm', 'test'],
    ]);
    expect(r.commands.lint.map((c) => c.argv)).toEqual([
      ['bundle', 'exec', 'rubocop'],
      ['pnpm', 'lint'],
    ]);
  });

  it('runs only its own commands when no other stack is live', async () => {
    const r = await resolveFor([pack('rails', rails)], { 'rails.marker': '', '.rspec': '' });
    expect(r.commands.lint).toEqual([{ packId: 'rails', argv: ['bundle', 'exec', 'rubocop'] }]);
  });
});

describe('resolvePacks: stacks', () => {
  it('lists every live stack in composition order, and reports none when nothing is detected', async () => {
    const r = await resolveFor([pack('beta', { order: 30 }), pack('alpha', { order: 10 })], {
      'alpha.marker': '',
      'beta.marker': '',
    });
    expect(r.stacks).toEqual(['alpha-stack', 'beta-stack']);
    const empty = await resolveFor([pack('alpha')], {});
    expect(empty.stacks).toEqual([]);
    expect(empty.commands).toEqual({ test: [], lint: [], typecheck: [], build: [] });
  });
});
