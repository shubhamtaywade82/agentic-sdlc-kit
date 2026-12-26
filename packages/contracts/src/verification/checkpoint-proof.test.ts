import { describe, expect, it } from 'vitest';
import { CheckpointProofSchema } from './checkpoint-proof.js';

const validProof = {
  schemaVersion: 1,
  id: 'proof-1',
  kind: 'unit',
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
  digest: 'd'.repeat(64),
  limitations: [],
};

describe('CheckpointProofSchema', () => {
  it('accepts a valid proof', () => {
    expect(CheckpointProofSchema.safeParse(validProof).success).toBe(true);
  });

  it('rejects an invalid digest', () => {
    expect(
      CheckpointProofSchema.safeParse({ ...validProof, digest: 'not-a-digest' }).success,
    ).toBe(false);
  });

  it('rejects an invalid command hash', () => {
    expect(
      CheckpointProofSchema.safeParse({ ...validProof, commandSha256: 'short' }).success,
    ).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(CheckpointProofSchema.safeParse({ ...validProof, extra: true }).success).toBe(false);
  });

  it('rejects an oversized tail only at the helper layer, not schema level', () => {
    const long = 'x'.repeat(3000);
    const parsed = CheckpointProofSchema.safeParse({ ...validProof, stdoutTail: long });
    expect(parsed.success).toBe(true);
  });
});