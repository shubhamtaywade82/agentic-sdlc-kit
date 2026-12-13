import { describe, expect, it } from 'vitest';
import { readCount, sumKnown, tally, tallyText, worstStatus } from '../src/dashboard/aggregate';

describe('tally', () => {
  it('counts each key and gives zero for every key that does not occur', () => {
    expect(tally(['pass', 'fail'] as const, ['pass', 'pass'])).toEqual({ pass: 2, fail: 0 });
  });

  it('refuses at compile time a value that is not one of its keys', () => {
    // @ts-expect-error 'skip' is not a key. At runtime it would count NaN, which no line prints.
    const counted = tally(['pass', 'fail'] as const, ['pass', 'skip']);
    expect(counted.pass).toBe(1);
  });
});

describe('worstStatus', () => {
  it('ranks unavailable over partial over ok, and an empty list as ok', () => {
    expect(worstStatus(['ok', 'partial', 'ok'])).toBe('partial');
    expect(worstStatus(['partial', 'unavailable'])).toBe('unavailable');
    expect(worstStatus([])).toBe('ok');
  });
});

describe('sumKnown', () => {
  it('sums known terms, and is null (UNKNOWN) when any term is unknown', () => {
    expect(sumKnown([1, 2, 3])).toBe(6);
    expect(sumKnown([])).toBe(0);
    expect(sumKnown([1, null, 3])).toBeNull();
  });
});

describe('readCount and tallyText', () => {
  it('reads UNKNOWN for an unavailable section or a null count, never zero', () => {
    expect(readCount('ok', 0)).toBe('0');
    expect(readCount('unavailable', 0)).toBe('UNKNOWN');
    expect(readCount('partial', null)).toBe('UNKNOWN');
    expect(tallyText('unavailable', { a: 0, b: 0 }, ['a', 'b'] as const)).toBe('a UNKNOWN · b UNKNOWN');
    expect(tallyText('ok', { a: 1, b: 0 }, ['a', 'b'] as const)).toBe('a 1 · b 0');
  });
});
