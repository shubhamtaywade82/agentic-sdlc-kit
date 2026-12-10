// scripts/tech-neutrality.test.ts
//
// Negative and boundary fixtures for the technology-neutrality ratchet. Fixtures are plain strings
// passed to pure functions; none of them is a file under packages/core/src or packages/cli/src, so
// the guard never sees them.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import {
  compareToBaseline,
  countsFrom,
  isGuardedSource,
  parseBaseline,
  referenceMap,
  referencesIn,
  serializeBaseline,
  type Counts,
} from './tech-neutrality.js';

describe('referencesIn', () => {
  test('matches whole tokens case-insensitively, with line numbers', () => {
    const text = 'const a = 1;\nRails.application;\n// rails-flow-explorer is optional\n';
    assert.deepEqual(referencesIn(text), [
      { token: 'rails', line: 2 },
      { token: 'rails', line: 3 },
    ]);
  });

  test('does not match a token embedded in a longer word', () => {
    assert.deepEqual(referencesIn('perfect railsish rubyist'), []);
  });

  test('matches an upper-case env name, where underscore is not a word boundary', () => {
    assert.deepEqual(referencesIn('const RFE_SERVER = 1;'), [{ token: 'rfe', line: 1 }]);
  });

  test('counts every occurrence on a line', () => {
    assert.equal(referencesIn('ruby and ruby again').length, 2);
  });

  test('counts a compound stack id as one token, without matching its parts', () => {
    assert.deepEqual(referencesIn("id: 'node-typescript'"), [
      { token: 'node-typescript', line: 1 },
    ]);
  });

  test('counts both parts of a compound name that contains two tokens', () => {
    const tokens = referencesIn("stack: 'ruby-rails'")
      .map((r) => r.token)
      .sort();
    assert.deepEqual(tokens, ['rails', 'ruby']);
  });
});

describe('isGuardedSource', () => {
  test('guards production source in core and cli', () => {
    assert.equal(isGuardedSource('packages/core/src/stacks/stack-pack.ts'), true);
    assert.equal(isGuardedSource('packages/cli/src/commands/rails.ts'), true);
  });

  test('skips tests, declarations, other packages, and non-TypeScript files', () => {
    assert.equal(isGuardedSource('packages/core/src/x.test.ts'), false);
    assert.equal(isGuardedSource('packages/cli/src/x.d.ts'), false);
    assert.equal(isGuardedSource('packages/contracts/src/x.ts'), false);
    assert.equal(isGuardedSource('scripts/x.ts'), false);
    assert.equal(isGuardedSource('packages/core/src/x.json'), false);
  });
});

describe('referenceMap and countsFrom', () => {
  test('omits files without references and tallies per token', () => {
    const map = referenceMap([
      { path: 'packages/core/src/a.ts', text: 'ruby ruby rspec' },
      { path: 'packages/core/src/b.ts', text: 'nothing to see here' },
    ]);
    assert.deepEqual([...map.keys()], ['packages/core/src/a.ts']);
    assert.deepEqual(countsFrom(map), {
      'packages/core/src/a.ts': { ruby: 2, rspec: 1 },
    });
  });
});

describe('compareToBaseline', () => {
  const base: Counts = { 'packages/core/src/a.ts': { ruby: 2 } };

  test('reports no drift when counts equal the baseline', () => {
    assert.deepEqual(compareToBaseline(base, base), { increased: [], stale: [] });
  });

  test('fails when an existing file gains a reference', () => {
    const current: Counts = { 'packages/core/src/a.ts': { ruby: 3 } };
    assert.deepEqual(compareToBaseline(current, base).increased, [
      { file: 'packages/core/src/a.ts', token: 'ruby', current: 3, allowed: 2 },
    ]);
  });

  test('fails when a new file introduces a token', () => {
    const current: Counts = { ...base, 'packages/cli/src/new.ts': { rails: 1 } };
    assert.deepEqual(compareToBaseline(current, base).increased, [
      { file: 'packages/cli/src/new.ts', token: 'rails', current: 1, allowed: 0 },
    ]);
  });

  test('fails when a file adds a new token alongside its old ones', () => {
    const current: Counts = { 'packages/core/src/a.ts': { ruby: 2, rspec: 1 } };
    assert.deepEqual(compareToBaseline(current, base).increased, [
      { file: 'packages/core/src/a.ts', token: 'rspec', current: 1, allowed: 0 },
    ]);
  });

  test('fails when references shrink, so the baseline is lowered in the same change', () => {
    const current: Counts = { 'packages/core/src/a.ts': { ruby: 1 } };
    assert.deepEqual(compareToBaseline(current, base).stale, [
      { file: 'packages/core/src/a.ts', token: 'ruby', current: 1, allowed: 2 },
    ]);
  });

  test('fails when a baselined file is removed', () => {
    assert.deepEqual(compareToBaseline({}, base).stale, [
      { file: 'packages/core/src/a.ts', token: 'ruby', current: 0, allowed: 2 },
    ]);
  });
});

describe('parseBaseline and serializeBaseline', () => {
  test('round-trips counts and writes keys in sorted order', () => {
    const counts: Counts = {
      'packages/core/src/b.ts': { ruby: 1, rails: 2 },
      'packages/core/src/a.ts': { rspec: 1 },
    };
    const text = serializeBaseline(counts);
    assert.deepEqual(parseBaseline(text), {
      'packages/core/src/a.ts': { rspec: 1 },
      'packages/core/src/b.ts': { rails: 2, ruby: 1 },
    });
    assert.ok(text.indexOf('a.ts') < text.indexOf('b.ts'));
  });

  test('rejects a baseline whose shape or counts could loosen the gate', () => {
    const bad = [
      '{"schemaVersion":2,"counts":{}}',
      '{"schemaVersion":1,"counts":[]}',
      '{"schemaVersion":1,"counts":{"a.ts":{"ruby":0}}}',
      '{"schemaVersion":1,"counts":{"a.ts":{"ruby":-1}}}',
      '{"schemaVersion":1,"counts":{"a.ts":{"ruby":1.5}}}',
      '{"schemaVersion":1,"counts":{"a.ts":3}}',
    ];
    for (const raw of bad) assert.throws(() => parseBaseline(raw), undefined, raw);
  });

  test('rejects text that is not JSON', () => {
    assert.throws(() => parseBaseline('{ not json'));
  });

  test('the committed baseline parses under the same rules', async () => {
    const raw = await fs.readFile(
      new URL('./tech-neutrality.baseline.json', import.meta.url),
      'utf8',
    );
    assert.ok(Object.keys(parseBaseline(raw)).length > 0);
  });
});

describe('committed guarded sources', () => {
  test('doctor.ts stays at its committed technology-reference baseline', async () => {
    const rel = 'packages/cli/src/commands/doctor.ts';
    const text = await fs.readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
    const current = countsFrom(referenceMap([{ path: rel, text }]));
    const baseline = parseBaseline(
      await fs.readFile(new URL('./tech-neutrality.baseline.json', import.meta.url), 'utf8'),
    );
    const { increased, stale } = compareToBaseline(current, baseline);
    assert.deepEqual(
      increased.filter((drift) => drift.file === rel),
      [],
      'doctor.ts grew a technology reference beyond its baseline',
    );
    assert.deepEqual(
      stale.filter((drift) => drift.file === rel),
      [],
      'doctor.ts dropped below its baseline; lower the baseline in the same commit',
    );
  });
});
