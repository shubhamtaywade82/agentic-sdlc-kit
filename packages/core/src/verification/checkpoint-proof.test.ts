import { describe, expect, it } from 'vitest';
import {
  buildCheckpointProof,
  capCheckpointTails,
  checkpointProofWithinLimits,
  parseCheckpointProof,
  truncateUtf8Tail,
  verifyCheckpointProof,
} from './checkpoint-proof.js';

const baseInput = {
  id: 'proof-1',
  kind: 'unit' as const,
  unit: 'alpha',
  fingerprint: 'abc',
  commandSha256: 'a'.repeat(64),
  commandLabel: 'pnpm test',
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: '2026-01-01T00:00:01.000Z',
  exitCode: 0,
  signal: null,
  stdoutBytes: 4,
  stderrBytes: 0,
  stdoutSha256: 'b'.repeat(64),
  stderrSha256: 'c'.repeat(64),
  stdoutTail: 'pass',
  stderrTail: '',
  error: null,
  evidenceUnchanged: true,
  verified: true,
  limitations: [],
};

describe('buildCheckpointProof and verifyCheckpointProof', () => {
  it('builds a verifiable proof', () => {
    const built = buildCheckpointProof(baseInput);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const verification = verifyCheckpointProof(built.value);
    expect(verification.ok).toBe(true);
    expect(verification.tampered).toBe(false);
  });

  it('detects a tampered field', () => {
    const built = buildCheckpointProof(baseInput);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const tampered = { ...built.value, verified: false };
    const verification = verifyCheckpointProof(tampered);
    expect(verification.ok).toBe(false);
    expect(verification.tampered).toBe(true);
  });

  it('rejects an invalid proof', () => {
    const parsed = parseCheckpointProof({ ...baseInput, digest: 'bad' });
    expect(parsed.ok).toBe(false);
  });
});

describe('truncateUtf8Tail', () => {
  it('leaves short text unchanged', () => {
    expect(truncateUtf8Tail('pass')).toBe('pass');
  });

  it('truncates to the byte limit without splitting a multibyte character', () => {
    const text = 'a'.repeat(2047) + 'é';
    const truncated = truncateUtf8Tail(text, 2048);
    expect(Buffer.byteLength(truncated, 'utf8')).toBeLessThanOrEqual(2048);
    expect(truncated.endsWith('é')).toBe(true);
  });

  it('caps proof tails and recomputes the digest', () => {
    const built = buildCheckpointProof({
      ...baseInput,
      stdoutTail: 'x'.repeat(3000),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const capped = capCheckpointTails(built.value);
    expect(checkpointProofWithinLimits(capped)).toBe(true);
    expect(verifyCheckpointProof(capped).ok).toBe(true);
  });
});