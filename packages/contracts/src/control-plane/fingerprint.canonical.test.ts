// packages/contracts/src/control-plane/fingerprint.canonical.test.ts
//
// SPEC §9.4 canonical serialization: order-independent, DELETED-aware,
// and exactly `sha256:<hex>` over the sorted `path:hash` lines.

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { computeFingerprint, DELETED_MARKER, normalizeRepoPath } from './fingerprint.js';

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

describe('SPEC §9.4 canonical fingerprint (ENF-03)', () => {
  it('is order-independent: input order never changes the digest', () => {
    const a = computeFingerprint(['src/a.ts', 'src/b.ts'], [sha256('A'), sha256('B')]);
    const b = computeFingerprint(['src/b.ts', 'src/a.ts'], [sha256('B'), sha256('A')]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.value).toBe(b.value);
  });

  it('sorts lines lexicographically before hashing', () => {
    const lines = ['src/b.ts:B', 'src/a.ts:A'].sort().join('\n');
    const r = computeFingerprint(['src/b.ts', 'src/a.ts'], ['B', 'A']);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(`sha256:${sha256(lines)}`);
  });

  it('uses the literal DELETED marker for gone files', () => {
    const lines = ['src/gone.ts:DELETED', 'src/kept.ts:K'].sort().join('\n');
    const r = computeFingerprint(
      ['src/gone.ts', 'src/kept.ts'],
      [DELETED_MARKER, 'K'],
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(`sha256:${sha256(lines)}`);
  });

  it('hashes an empty path list deterministically', () => {
    const r = computeFingerprint([], []);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(`sha256:${sha256('')}`);
  });

  it('refuses mismatched paths/hashes lengths', () => {
    const r = computeFingerprint(['a'], []);
    expect(r.ok).toBe(false);
  });

  it('normalizes repo-relative POSIX paths and refuses escapes', () => {
    expect(normalizeRepoPath('./src//a.ts')).toBe('src/a.ts');
    expect(normalizeRepoPath('src\\win.ts')).toBe('src/win.ts');
    expect(normalizeRepoPath('../escape.ts')).toBeNull();
    expect(normalizeRepoPath('/abs.ts')).toBeNull();
    expect(normalizeRepoPath('C:/abs.ts')).toBeNull();
  });
});
