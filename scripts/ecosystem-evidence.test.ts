// scripts/ecosystem-evidence.test.ts
//
// Tooling tests for REG-016: generated per-repository evidence (ecosystem/observed.json)
// and the rules that tie the hand-written registry to it. Everything here is offline and
// deterministic: the generator is driven by an in-memory source, and run-date checks take
// the date as an argument. Run via `node --import tsx --test` in test:tooling.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  diffObservations,
  latestSemverTag,
  loadObserved,
  modsFacts,
  observe,
  serializeObserved,
  type ObservationSource,
  type ObservedRegistry,
} from './ecosystem-observe.js';
import {
  isSelfReferentialCommit,
  loadRegistry,
  validateRegistry,
} from './validate-ecosystem-registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'shubhamtaywade82/agentic-sdlc-kit';
const KIT_SHA = 'a'.repeat(40);
const MODS_SHA = 'b'.repeat(40);

const baseRepo = {
  role: 'domain-sdk',
  ownership: 'canonical',
  distributions: [{ type: 'npm' }],
  consumers: [],
  dependencies: [],
  releaseAuthority: 'self',
  releaseAuthorityStatus: 'verified',
  adoptionStatus: 'not-adopted',
  audit: true,
  visibility: 'public',
  archived: false,
  integrationStatus: 'verified',
  evidence: ['https://github.com/shubhamtaywade82/example'],
  confidence: 'medium',
};

function kitRecord(): Record<string, unknown> {
  return {
    ...baseRepo,
    name: 'agentic-sdlc-kit',
    repository: SELF,
    distributions: [
      { type: 'npm', workspace: 'packages/*', publicPackages: ['@x/core', '@x/cli'] },
    ],
  };
}

function modsRecord(summary: string): Record<string, unknown> {
  return {
    ...baseRepo,
    name: 'agentic-mods',
    repository: 'shubhamtaywade82/agentic-mods',
    distributions: [{ type: 'marketplace-plugin' }],
    summary,
  };
}

function registry(repos: Record<string, unknown>[], over: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    updated: '2026-12-17',
    inventoryEvidence: {
      scanDate: '2026-12-17',
      coverage: 'fixture coverage',
      evidenceSource: 'fixture',
      confidence: 'high',
      sourceCommit: KIT_SHA,
      maxStalenessDays: 14,
      ...over,
    },
    repositories: repos,
  };
}

function observed(over: Partial<ObservedRegistry> = {}): ObservedRegistry {
  return {
    generatedBy: 'scripts/ecosystem-observe.ts',
    observedOn: '2026-12-17',
    repositories: [
      {
        name: 'agentic-mods',
        repository: 'shubhamtaywade82/agentic-mods',
        defaultBranch: 'main',
        headSha: MODS_SHA,
        latestRelease: { tag: 'v1.2.0', version: '1.2.0' },
        npm: [],
        facts: { nativeMods: 49, vendoredKitPlugins: 4, totalMods: 53 },
      },
      {
        name: 'agentic-sdlc-kit',
        repository: SELF,
        defaultBranch: 'main',
        headSha: KIT_SHA,
        latestRelease: { tag: 'v2.7.1', version: '2.7.1' },
        npm: [
          { name: '@x/cli', version: '2.7.1' },
          { name: '@x/core', version: '2.7.1' },
        ],
      },
    ],
    ...over,
  };
}

const NATIVE_MODS = JSON.stringify({
  mods: [
    { name: 'a', path: 'mods/a' },
    { name: 'b', path: 'mods/b' },
    { name: 'c', path: 'plugins/c' },
  ],
});

function fakeSource(): ObservationSource {
  return {
    async headOf(slug) {
      return { branch: 'main', sha: slug === SELF ? 'c'.repeat(40) : MODS_SHA };
    },
    async tagsOf(slug) {
      return slug === SELF ? ['v2.7.1', 'v2.10.0-rc.1', 'v2.7.0', 'nightly'] : ['v1.2.0'];
    },
    async npmVersion(pkg) {
      return pkg === '@x/core' ? '2.7.1' : null;
    },
    async fileAt(slug, sha, file) {
      return slug === 'shubhamtaywade82/agentic-mods' &&
        sha === MODS_SHA &&
        file === 'registry/native-mods.json'
        ? NATIVE_MODS
        : null;
    },
  };
}

describe('REG-016 generator', () => {
  test('latestSemverTag picks the highest release tag and ignores pre-releases and non-semver tags', () => {
    assert.deepEqual(latestSemverTag(['v2.7.1', 'v2.10.0-rc.1', 'v2.7.0', 'nightly', 'v2.9.3']), {
      tag: 'v2.9.3',
      version: '2.9.3',
    });
    assert.deepEqual(latestSemverTag(['1.0.0', '0.9.0']), { tag: '1.0.0', version: '1.0.0' });
    assert.equal(latestSemverTag(['nightly']), null);
  });

  test('latestSemverTag accepts a package-name prefix such as ci-agent-v0.7.0', () => {
    assert.deepEqual(latestSemverTag(['ci-agent-v0.6.2', 'ci-agent-v0.7.0']), {
      tag: 'ci-agent-v0.7.0',
      version: '0.7.0',
    });
  });

  test('modsFacts counts native mods and vendored Kit plugins from native-mods.json', () => {
    assert.deepEqual(modsFacts(NATIVE_MODS), {
      nativeMods: 2,
      vendoredKitPlugins: 1,
      totalMods: 3,
    });
  });

  test('modsFacts rejects a file that has no mods array', () => {
    assert.throws(() => modsFacts('{}'), /mods/);
  });

  test('observe records head, release, npm and facts, and is deterministic', async () => {
    const reg = registry([kitRecord(), modsRecord('x')]);
    const a = await observe(reg, fakeSource(), { observedOn: '2026-12-17', selfRepository: SELF });
    const b = await observe(reg, fakeSource(), { observedOn: '2026-12-17', selfRepository: SELF });
    assert.equal(serializeObserved(a), serializeObserved(b));
    assert.deepEqual(
      a.repositories.map((r) => r.name),
      ['agentic-mods', 'agentic-sdlc-kit'],
    );
    const mods = a.repositories[0];
    assert.equal(mods.headSha, MODS_SHA);
    assert.deepEqual(mods.facts, { nativeMods: 2, vendoredKitPlugins: 1, totalMods: 3 });
    const kit = a.repositories[1];
    assert.deepEqual(kit.latestRelease, { tag: 'v2.7.1', version: '2.7.1' });
    assert.deepEqual(kit.npm, [
      { name: '@x/cli', version: null },
      { name: '@x/core', version: '2.7.1' },
    ]);
  });

  test('observe records the registry host at sourceCommit, not at its moving HEAD', async () => {
    const reg = registry([kitRecord(), modsRecord('x')]);
    const o = await observe(reg, fakeSource(), { observedOn: '2026-12-17', selfRepository: SELF });
    assert.equal(o.repositories[1].headSha, KIT_SHA);
  });

  test('observe fails closed when a repository cannot be read', async () => {
    const src = fakeSource();
    const original = new Error('unreachable');
    src.headOf = async () => {
      throw original;
    };
    await assert.rejects(
      observe(registry([kitRecord()]), src, { observedOn: '2026-12-17', selfRepository: SELF }),
      (err: Error) => /agentic-sdlc-kit.*unreachable/.test(err.message) && err.cause === original,
    );
  });

  test('serializeObserved ends with one newline and uses two-space indentation', () => {
    const text = serializeObserved(observed());
    assert.ok(text.endsWith('}\n') && !text.endsWith('\n\n'));
    assert.ok(text.includes('\n  "observedOn"'));
  });

  test('diffObservations ignores the observation date and names each changed field', () => {
    const fresh = observed({ observedOn: '2026-12-30' });
    assert.deepEqual(diffObservations(observed(), fresh), []);
    const reordered = observed();
    reordered.repositories[0] = {
      ...reordered.repositories[0],
      facts: { totalMods: 53, vendoredKitPlugins: 4, nativeMods: 49 },
    };
    assert.deepEqual(diffObservations(observed(), reordered), [], 'key order is not drift');
    const moved = observed();
    moved.repositories[0] = { ...moved.repositories[0], headSha: 'd'.repeat(40) };
    moved.repositories.push({ ...moved.repositories[1], name: 'new-repo' });
    assert.deepEqual(diffObservations(observed(), moved), [
      'agentic-mods.headSha: committed bbbbbbbbbb, fresh dddddddddd',
      'new-repo: not in the committed evidence',
    ]);
  });
});

describe('REG-016 validator: generated evidence', () => {
  const ok = (summary = 'Marketplace: 49 mods, four vendored Kit plugins.') =>
    validateRegistry(registry([kitRecord(), modsRecord(summary)]), { observed: observed() });

  test('accepts a registry whose evidence covers every record', () => {
    assert.deepEqual(ok().errors, []);
  });

  test('rejects a record with no observation and an observation with no record', () => {
    const o = observed();
    o.repositories[0] = { ...o.repositories[0], name: 'stray' };
    const r = validateRegistry(registry([kitRecord(), modsRecord('x')]), { observed: o });
    assert.ok(r.errors.includes('observed: agentic-mods has no generated evidence'));
    assert.ok(r.errors.includes('observed: stray is not a registered repository'));
  });

  test('rejects evidence whose slug or head SHA does not match', () => {
    const o = observed();
    o.repositories[0] = { ...o.repositories[0], repository: 'someone/else', headSha: 'abc' };
    const r = validateRegistry(registry([kitRecord(), modsRecord('x')]), { observed: o });
    assert.ok(
      r.errors.includes('observed: agentic-mods repository someone/else differs from the registry'),
    );
    assert.ok(r.errors.includes('observed: agentic-mods headSha must be a 40-hex commit SHA'));
  });

  test('rejects registry-host evidence that is not at inventoryEvidence.sourceCommit', () => {
    const r = validateRegistry(
      registry([kitRecord(), modsRecord('x')], { sourceCommit: 'f'.repeat(40) }),
      { observed: observed() },
    );
    assert.ok(
      r.errors.includes(
        'observed: agentic-sdlc-kit headSha must equal inventoryEvidence.sourceCommit',
      ),
    );
  });

  test('rejects a hand-written mod count that differs from the generated count', () => {
    const r = ok('Marketplace: 47 mods, four vendored Kit plugins.');
    assert.deepEqual(r.errors, ['agentic-mods: summary says 47 mods; generated evidence says 49']);
  });

  test('rejects a hand-written vendored-plugin count that differs, in words or digits', () => {
    const r = ok('Marketplace: 49 mods, 3 vendored Kit plugins.');
    assert.deepEqual(r.errors, [
      'agentic-mods: summary says 3 vendored Kit plugins; generated evidence says 4',
    ]);
  });

  test('rejects a count claim on a record with no generated count', () => {
    const kit = { ...kitRecord(), notes: 'Ships 9 mods as scaffold.' };
    const r = validateRegistry(registry([kit, modsRecord('49 mods')]), { observed: observed() });
    assert.ok(
      r.errors.includes(
        'agentic-sdlc-kit: notes says 9 mods, but there is no generated count to check it against',
      ),
    );
  });
});

describe('REG-016 validator: staleness against the run date', () => {
  const reg = () => registry([kitRecord(), modsRecord('49 mods')]);

  test('accepts evidence inside maxStalenessDays of the run date', () => {
    assert.deepEqual(
      validateRegistry(reg(), { observed: observed(), today: '2026-12-31' }).errors,
      [],
    );
  });

  test('rejects scanDate and observedOn older than maxStalenessDays on the run date', () => {
    const r = validateRegistry(reg(), { observed: observed(), today: '2027-01-01' });
    assert.ok(
      r.errors.includes(
        'inventoryEvidence.scanDate 2026-12-17 is 15 days old on 2027-01-01 (max 14)',
      ),
    );
    assert.ok(
      r.errors.includes('observed.observedOn 2026-12-17 is 15 days old on 2027-01-01 (max 14)'),
    );
  });

  test('fails closed when a run date is given but maxStalenessDays is missing', () => {
    const r = registry([kitRecord(), modsRecord('49 mods')]);
    delete (r.inventoryEvidence as Record<string, unknown>).maxStalenessDays;
    const result = validateRegistry(r, { observed: observed(), today: '2026-12-18' });
    assert.ok(
      result.errors.includes('inventoryEvidence.maxStalenessDays: required to check staleness'),
    );
  });
});

describe('REG-016 validator: sourceCommit provenance', () => {
  test('isSelfReferentialCommit matches full and abbreviated SHAs of registry-editing commits', () => {
    const edits = ['41beb11cd9544e95a07e9382fb08ab0f35cbafac', 'a53be0e' + '0'.repeat(33)];
    assert.equal(isSelfReferentialCommit('41beb11', edits), true);
    assert.equal(isSelfReferentialCommit('41beb11cd9544e95a07e9382fb08ab0f35cbafac', edits), true);
    assert.equal(isSelfReferentialCommit('051012c', edits), false);
  });

  test('rejects a sourceCommit that is itself a commit editing registry.json', () => {
    const r = validateRegistry(registry([kitRecord(), modsRecord('49 mods')]), {
      observed: observed(),
      registryCommits: [KIT_SHA],
    });
    assert.ok(
      r.errors.includes(
        'inventoryEvidence.sourceCommit: aaaaaaaaaa edits ecosystem/registry.json; it must name the commit the scan was based on',
      ),
    );
  });
});

describe('REG-016 validator: aliases', () => {
  test('accepts an alias that no record uses as its name', () => {
    const kit = { ...kitRecord(), aliases: ['old-kit'] };
    assert.deepEqual(validateRegistry(registry([kit, modsRecord('49 mods')])).errors, []);
  });

  test('rejects an alias that collides with a name or another alias, or is not kebab-case', () => {
    const kit = { ...kitRecord(), aliases: ['agentic-mods', 'Bad Name'] };
    const mods = { ...modsRecord('49 mods'), aliases: ['shared'] };
    const kit2 = { ...kit, aliases: ['agentic-mods', 'Bad Name', 'shared'] };
    const r = validateRegistry(registry([kit2, mods]));
    assert.ok(
      r.errors.includes('agentic-sdlc-kit: alias "agentic-mods" is already a registered name'),
    );
    assert.ok(r.errors.includes('agentic-sdlc-kit: alias "Bad Name" must be lowercase kebab-case'));
    assert.ok(
      r.errors.includes('agentic-mods: alias "shared" is also an alias of agentic-sdlc-kit'),
    );
  });
});

describe('committed registry and evidence', () => {
  test('ecosystem/observed.json covers ecosystem/registry.json (offline rules)', async () => {
    const result = validateRegistry(await loadRegistry(), { observed: await loadObserved() });
    assert.deepEqual(result.errors, []);
  });

  test('lists agentic-rails-pack with ruby-agent-skills as its alias', async () => {
    const reg = await loadRegistry();
    const pack = reg.repositories.find((r) => r.name === 'agentic-rails-pack');
    assert.ok(pack, 'agentic-rails-pack is registered');
    assert.deepEqual(pack.aliases, ['ruby-agent-skills']);
    assert.equal(pack.repository, 'shubhamtaywade82/agentic-rails-pack');
    assert.ok(reg.repositories.some((r) => r.name === 'agent-memory-kit'));
  });

  test('registry.schema.json declares every key ecosystem/registry.json uses', async () => {
    const schema = JSON.parse(
      await readFile(path.join(ROOT, 'ecosystem/registry.schema.json'), 'utf8'),
    );
    const reg = await loadRegistry();
    const invKeys = Object.keys(schema.properties.inventoryEvidence.properties);
    const recKeys = Object.keys(schema.properties.repositories.items.properties);
    const missing = [
      ...Object.keys(reg.inventoryEvidence)
        .filter((k) => !invKeys.includes(k))
        .map((k) => `inventoryEvidence.${k}`),
      ...[...new Set(reg.repositories.flatMap((r) => Object.keys(r)))]
        .filter((k) => !recKeys.includes(k))
        .map((k) => `repositories[].${k}`),
    ];
    assert.deepEqual(missing, []);
  });
});
