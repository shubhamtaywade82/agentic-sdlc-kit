import { describe, expect, it } from 'vitest';
import { matchesKitRange } from './version-range.js';

describe('matchesKitRange', () => {
  it.each([
    ['1.19.0', '>=1.19.0 <2.0.0', 'match'],
    ['1.20.3', '>=1.19.0 <2.0.0', 'match'],
    ['1.99.0', '>=1.19.0 <2.0.0', 'match'],
    ['1.18.9', '>=1.19.0 <2.0.0', 'mismatch'],
    ['2.0.0', '>=1.19.0 <2.0.0', 'mismatch'],
    ['1.2.3', '=1.2.3', 'match'],
    ['1.2.4', '=1.2.3', 'mismatch'],
    ['1.2.3', '>1.2.3', 'mismatch'],
    ['1.2.3', '<=1.2.3', 'match'],
  ])('kit %s against %s is %s', (version, range, expected) => {
    expect(matchesKitRange(version, range)).toBe(expected);
  });

  it.each(['^1.0.0', '~1.0.0', '>= 1.0.0', '1.2', 'v1.2.3', '', '>=1.0.0 banana'])(
    'refuses the unsupported range %j as invalid',
    (range) => {
      expect(matchesKitRange('1.19.0', range)).toBe('invalid');
    },
  );

  it('reports an invalid kit version rather than matching it', () => {
    expect(matchesKitRange('dev', '>=1.0.0')).toBe('invalid');
  });
});
