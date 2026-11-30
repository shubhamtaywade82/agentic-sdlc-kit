import { describe, expect, it } from 'vitest';
import { luhnValid, verhoeffCheckDigit, verhoeffValid } from './validators.js';

describe('verhoeff', () => {
  it('accepts a valid number and rejects a one-digit change', () => {
    expect(verhoeffValid('2363')).toBe(true);
    expect(verhoeffValid('2364')).toBe(false);
  });

  it('computes the check digit for payload 236 as 3', () => {
    expect(verhoeffCheckDigit('236')).toBe('3');
  });

  it('round-trips generated payloads and detects any single wrong check digit', () => {
    let seed = 12345;
    const next = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff);
    for (let i = 0; i < 200; i++) {
      let payload = String(2 + (next() % 8));
      for (let j = 0; j < 10; j++) payload += String(next() % 10);
      const full = payload + verhoeffCheckDigit(payload);
      expect(verhoeffValid(full)).toBe(true);
      const wrong = String((Number(full.at(-1)) + 1) % 10);
      expect(verhoeffValid(full.slice(0, -1) + wrong)).toBe(false);
    }
  });

  it('rejects non-digit input instead of throwing', () => {
    expect(verhoeffValid('23a3')).toBe(false);
    expect(verhoeffValid('')).toBe(false);
    expect(() => verhoeffCheckDigit('12x')).toThrow(RangeError);
  });
});

describe('luhn', () => {
  it('accepts a known test card number and rejects a changed digit', () => {
    expect(luhnValid('4111111111111111')).toBe(true);
    expect(luhnValid('4111111111111112')).toBe(false);
    expect(luhnValid('41a1')).toBe(false);
  });
});
