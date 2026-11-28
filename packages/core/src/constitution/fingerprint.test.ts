import { describe, expect, it } from 'vitest';
import { computeFingerprint, normalizeSnippet } from './fingerprint.js';

describe('computeFingerprint', () => {
  it('is stable under whitespace-only reformatting', () => {
    const a = computeFingerprint('ARCH-CORE-001', 'a.ts', "import {  x }  from 'y'");
    const b = computeFingerprint('ARCH-CORE-001', 'a.ts', "import {\n  x }\n  from 'y'");
    expect(a).toBe(b);
  });

  it('changes with rule, path or snippet', () => {
    const base = computeFingerprint('ARCH-CORE-001', 'a.ts', 'import x');
    expect(computeFingerprint('ARCH-CLI-001', 'a.ts', 'import x')).not.toBe(base);
    expect(computeFingerprint('ARCH-CORE-001', 'b.ts', 'import x')).not.toBe(base);
    expect(computeFingerprint('ARCH-CORE-001', 'a.ts', 'import y')).not.toBe(base);
  });

  it('is sha256 hex', () => {
    expect(computeFingerprint('ARCH-CORE-001', 'a.ts', 'x')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('normalizeSnippet collapses and trims whitespace', () => {
    expect(normalizeSnippet('  a \n\t b  ')).toBe('a b');
  });
});
