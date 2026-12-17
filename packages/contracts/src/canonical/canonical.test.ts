import { describe, it, expect } from 'vitest';
import { canonicalizeJson } from './canonical.js';

describe('canonicalizeJson', () => {
  it('sorts keys and removes whitespace', () => {
    const a = { b: 2, a: 1 };
    const b = { a: 1, b: 2 };
    expect(canonicalizeJson(a)).toBe(canonicalizeJson(b));
    expect(canonicalizeJson(a)).toBe('{"a":1,"b":2}');
  });

  it('handles nested objects and arrays', () => {
    const v = { z: [3, 1, 2], a: { c: 'x', b: true } };
    expect(canonicalizeJson(v)).toBe('{"a":{"b":true,"c":"x"},"z":[3,1,2]}');
  });

  it('rejects non-finite numbers', () => {
    expect(() => canonicalizeJson(NaN)).toThrow();
    expect(() => canonicalizeJson(Infinity)).toThrow();
  });
});
