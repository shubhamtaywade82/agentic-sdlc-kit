import { stringify } from 'yaml';
import { describe, expect, it } from 'vitest';
import { loadPackSet, type PackSetResult, type PackSource } from './load.js';

const KIT = '1.19.0';

function pack(id: string, extra: Record<string, unknown> = {}, dirName: string = id): PackSource {
  const manifest = {
    schemaVersion: 1,
    id,
    name: `${id} pack`,
    description: `${id} detection`,
    version: '1.0.0',
    stacks: [`${id}-stack`],
    kitCompatibility: '>=1.0.0 <2.0.0',
    ...extra,
  };
  return { dirName, source: `packs/${dirName}/pack.yml`, text: stringify(manifest) };
}

function loaded(result: PackSetResult): string[] {
  return result.packs.map((p) => p.manifest.id);
}

function codes(result: PackSetResult): string[] {
  return result.diagnostics.map((d) => `${d.source} ${d.refusal}`).sort();
}

describe('loadPackSet: admission', () => {
  it('loads a valid set sorted by id with no diagnostics', () => {
    const result = loadPackSet([pack('zeta'), pack('alpha')], KIT);
    expect(loaded(result)).toEqual(['alpha', 'zeta']);
    expect(result.diagnostics).toEqual([]);
  });

  it('gives the same result for any input order, including the diagnostics', () => {
    const alpha = pack('alpha');
    const beta = pack('beta', { dependsOn: ['alpha'] });
    const gamma = pack('gamma', { supersedes: ['alpha-stack'] });
    const delta = pack('delta', { dependsOn: ['ghost'] });
    const forward = loadPackSet([alpha, beta, gamma, delta], KIT);
    const backward = loadPackSet([delta, gamma, beta, alpha], KIT);
    expect(backward).toEqual(forward);
    expect(loaded(forward)).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('refuses YAML that does not parse and still loads the rest', () => {
    const broken = { dirName: 'broken', source: 'packs/broken/pack.yml', text: 'id: [unclosed' };
    const result = loadPackSet([broken, pack('alpha')], KIT);
    expect(codes(result)).toEqual(['packs/broken/pack.yml yaml-invalid']);
    expect(loaded(result)).toEqual(['alpha']);
  });

  it('refuses empty and non-mapping documents as schema failures', () => {
    const result = loadPackSet(
      [
        { dirName: 'empty', source: 'packs/empty/pack.yml', text: '' },
        { dirName: 'list', source: 'packs/list/pack.yml', text: '- one\n- two\n' },
      ],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/empty/pack.yml schema-invalid',
      'packs/list/pack.yml schema-invalid',
    ]);
  });

  it('refuses an unknown key and names it, so a typo cannot drop a command silently', () => {
    const result = loadPackSet([pack('alpha', { commnds: { test: [] } })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml schema-invalid']);
    expect(result.diagnostics[0]?.message).toContain('commnds');
  });

  it('refuses the removed scripts field with a pointer to commands', () => {
    const result = loadPackSet([pack('alpha', { scripts: [{ run: 'x' }] })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml schema-invalid']);
    expect(result.diagnostics[0]?.message).toContain('commands');
  });

  it('refuses a manifest whose id does not match its directory', () => {
    const result = loadPackSet([pack('alpha', {}, 'other')], KIT);
    expect(codes(result)).toEqual(['packs/other/pack.yml id-mismatch']);
    expect(loaded(result)).toEqual([]);
  });

  it('refuses a kit range that is not a comparator range', () => {
    const result = loadPackSet([pack('alpha', { kitCompatibility: '^1.0.0' })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml kit-range-invalid']);
  });

  it('refuses a pack whose kit range excludes this kit', () => {
    const result = loadPackSet([pack('alpha', { kitCompatibility: '>=2.0.0' })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml kit-incompatible']);
  });

  it('refuses every pack when the kit version itself is not a plain X.Y.Z', () => {
    const result = loadPackSet([pack('alpha'), pack('beta')], 'latest');
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml kit-range-invalid',
      'packs/beta/pack.yml kit-range-invalid',
    ]);
    expect(result.diagnostics[0]?.message).toContain('latest');
  });
});

describe('loadPackSet: identity and claims', () => {
  it('refuses every copy of a duplicated id, and keeps unrelated packs', () => {
    const copy = { ...pack('alpha'), source: 'vendor/alpha/pack.yml' };
    const result = loadPackSet([pack('alpha'), copy, pack('beta')], KIT);
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml duplicate-pack-id',
      'vendor/alpha/pack.yml duplicate-pack-id',
    ]);
    expect(loaded(result)).toEqual(['beta']);
  });

  it('does not treat a copy refused for kit incompatibility as a duplicate of its sibling', () => {
    const stale = {
      ...pack('alpha', { kitCompatibility: '>=2.0.0' }),
      source: 'old/alpha/pack.yml',
    };
    const result = loadPackSet([stale, pack('alpha')], KIT);
    expect(codes(result)).toEqual(['old/alpha/pack.yml kit-incompatible']);
    expect(result.packs.map((p) => p.source)).toEqual(['packs/alpha/pack.yml']);
  });

  it('refuses every pack that claims the same stack', () => {
    const result = loadPackSet(
      [pack('alpha', { stacks: ['shared'] }), pack('beta', { stacks: ['shared'] }), pack('gamma')],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml stack-conflict',
      'packs/beta/pack.yml stack-conflict',
    ]);
    expect(loaded(result)).toEqual(['gamma']);
  });

  it('refuses an alias that collides with a stack of another pack', () => {
    const result = loadPackSet(
      [pack('alpha', { stacks: ['alpha-stack'], aliases: ['beta-stack'] }), pack('beta')],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml stack-conflict',
      'packs/beta/pack.yml stack-conflict',
    ]);
  });

  it('refuses a pack that lists the same stack twice', () => {
    const result = loadPackSet([pack('alpha', { stacks: ['alpha-stack', 'alpha-stack'] })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml stack-conflict']);
  });
});

describe('loadPackSet: dependencies', () => {
  it('refuses a pack whose dependency is absent', () => {
    const result = loadPackSet([pack('beta', { dependsOn: ['alpha'] })], KIT);
    expect(codes(result)).toEqual(['packs/beta/pack.yml unloadable-dependency']);
    expect(loaded(result)).toEqual([]);
  });

  it('cascades a refusal to every transitive dependant', () => {
    const result = loadPackSet(
      [
        pack('alpha', { dependsOn: ['ghost'] }),
        pack('beta', { dependsOn: ['alpha'] }),
        pack('gamma'),
      ],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml unloadable-dependency',
      'packs/beta/pack.yml unloadable-dependency',
    ]);
    expect(loaded(result)).toEqual(['gamma']);
  });

  it('loads a valid dependency chain in full', () => {
    const result = loadPackSet(
      [
        pack('gamma', { dependsOn: ['beta'] }),
        pack('beta', { dependsOn: ['alpha'] }),
        pack('alpha'),
      ],
      KIT,
    );
    expect(loaded(result)).toEqual(['alpha', 'beta', 'gamma']);
    expect(result.diagnostics).toEqual([]);
  });

  it('refuses a cycle, and every pack downstream of it, while loading unrelated packs', () => {
    const result = loadPackSet(
      [
        pack('alpha', { dependsOn: ['beta'] }),
        pack('beta', { dependsOn: ['alpha'] }),
        pack('gamma', { dependsOn: ['alpha'] }),
        pack('delta'),
      ],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml dependency-cycle',
      'packs/beta/pack.yml dependency-cycle',
      'packs/gamma/pack.yml dependency-cycle',
    ]);
    expect(loaded(result)).toEqual(['delta']);
  });

  it('refuses a pack that depends on itself', () => {
    const result = loadPackSet([pack('alpha', { dependsOn: ['alpha'] })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml dependency-cycle']);
  });
});

describe('loadPackSet: per-pack declarations', () => {
  it('refuses a detection whose stack the pack does not list', () => {
    const detection = [{ stack: 'ghost-stack', requires: { exists: 'x' } }];
    const result = loadPackSet([pack('alpha', { detection })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml undeclared-stack']);
    expect(result.diagnostics[0]?.message).toContain('ghost-stack');
  });

  it('refuses a command that names a tool the pack does not declare', () => {
    const commands = { test: [{ when: 'vitest', argv: ['vitest', 'run'] }] };
    const result = loadPackSet([pack('alpha', { commands })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml unknown-tool']);
  });

  it('accepts a command whose tool is declared', () => {
    const tools = [{ id: 'vitest', requires: { exists: 'vitest.config.ts' } }];
    const commands = { test: [{ when: 'vitest', argv: ['vitest', 'run'] }] };
    const result = loadPackSet([pack('alpha', { tools, commands })], KIT);
    expect(loaded(result)).toEqual(['alpha']);
  });
});

describe('loadPackSet: supersession cycles', () => {
  it('refuses packs that supersede each other, since no pack would win', () => {
    const result = loadPackSet(
      [
        pack('alpha', { supersedes: ['beta-stack'] }),
        pack('beta', { supersedes: ['alpha-stack'] }),
        pack('gamma'),
      ],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml supersedes-cycle',
      'packs/beta/pack.yml supersedes-cycle',
    ]);
    expect(loaded(result)).toEqual(['gamma']);
  });

  it('accepts a chain of supersession, which is acyclic', () => {
    const result = loadPackSet(
      [
        pack('alpha'),
        pack('beta', { supersedes: ['alpha-stack'] }),
        pack('gamma', { supersedes: ['beta-stack'] }),
      ],
      KIT,
    );
    expect(loaded(result)).toEqual(['alpha', 'beta', 'gamma']);
    expect(result.diagnostics).toEqual([]);
  });
});

describe('loadPackSet: supersedes', () => {
  it('accepts a supersedes entry that names a stack another pack declares', () => {
    const result = loadPackSet([pack('alpha'), pack('beta', { supersedes: ['alpha-stack'] })], KIT);
    expect(loaded(result)).toEqual(['alpha', 'beta']);
    expect(result.diagnostics).toEqual([]);
  });

  it('refuses a supersedes entry that names no loaded stack, which is usually a typo', () => {
    const result = loadPackSet([pack('beta', { supersedes: ['ghost-stack'] })], KIT);
    expect(codes(result)).toEqual(['packs/beta/pack.yml invalid-supersedes']);
  });

  it('refuses a pack that supersedes its own stack', () => {
    const result = loadPackSet([pack('alpha', { supersedes: ['alpha-stack'] })], KIT);
    expect(codes(result)).toEqual(['packs/alpha/pack.yml invalid-supersedes']);
  });

  it('does not accept a stack whose only declaring pack was refused', () => {
    const result = loadPackSet(
      [
        pack('alpha', { kitCompatibility: '>=2.0.0' }),
        pack('beta', { supersedes: ['alpha-stack'] }),
      ],
      KIT,
    );
    expect(codes(result)).toEqual([
      'packs/alpha/pack.yml kit-incompatible',
      'packs/beta/pack.yml invalid-supersedes',
    ]);
    expect(loaded(result)).toEqual([]);
  });
});
