// packages/core/src/verification/checkpoint-proof.ts
//
// Checkpoint proof helpers (WP-AIDLC-CHECKPOINT-PROOF-01).
//
// A checkpoint proof is verification INPUT. It binds a command result to a
// source fingerprint and bounded output, but it is not completion authority,
// phase evidence, or a policy decision.

import { createHash } from 'node:crypto';
import {
  type CheckpointProof,
  checkpointProofSchema,
  CHECKPOINT_PROOF_SCHEMA_VERSION,
  CHECKPOINT_PROOF_TAIL_MAX_BYTES,
} from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface CheckpointProofInput extends Omit<CheckpointProof, 'digest' | 'schemaVersion'> {}

export interface CheckpointProofVerification {
  readonly ok: boolean;
  readonly expectedDigest: string;
  readonly actualDigest: string;
  readonly tampered: boolean;
}

export function parseCheckpointProof(raw: unknown): Result<CheckpointProof> {
  const parsed = checkpointProofSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: Errors.contractInvalid(`checkpoint proof invalid: ${parsed.error.message}`),
    };
  }
  return { ok: true, value: parsed.data };
}

export function checkpointProofDigest(proof: CheckpointProofInput): string {
  return createHash('sha256')
    .update(JSON.stringify(proof), 'utf8')
    .digest('hex');
}

export function buildCheckpointProof(input: CheckpointProofInput): Result<CheckpointProof> {
  const base = checkpointProofSchema.omit({ digest: true }).safeParse({
    schemaVersion: CHECKPOINT_PROOF_SCHEMA_VERSION,
    ...input,
  });
  if (!base.success) {
    return {
      ok: false,
      error: Errors.contractInvalid(`checkpoint proof invalid: ${base.error.message}`),
    };
  }
  const digest = checkpointProofDigest(base.data);
  return parseCheckpointProof({ ...base.data, digest });
}

export function verifyCheckpointProof(proof: CheckpointProof): CheckpointProofVerification {
  const { digest, ...rest } = proof;
  const expectedDigest = checkpointProofDigest(rest);
  return {
    ok: digest === expectedDigest,
    expectedDigest,
    actualDigest: digest,
    tampered: digest !== expectedDigest,
  };
}

export function truncateUtf8Tail(
  text: string,
  maxBytes: number = CHECKPOINT_PROOF_TAIL_MAX_BYTES,
): string {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length <= maxBytes) return text;
  let start = bytes.length - maxBytes;
  while (start < bytes.length) {
    const byte = bytes[start];
    if (byte === undefined || (byte & 0xc0) !== 0x80) break;
    start += 1;
  }
  return bytes.subarray(start).toString('utf8');
}

export function capCheckpointTails(proof: CheckpointProof): CheckpointProof {
  const { digest: _digest, ...rest } = proof;
  const capped: CheckpointProofInput = {
    ...rest,
    stdoutTail: truncateUtf8Tail(proof.stdoutTail),
    stderrTail: truncateUtf8Tail(proof.stderrTail),
  };
  const built = buildCheckpointProof(capped);
  if (!built.ok) throw new Error('capped checkpoint proof became invalid');
  return built.value;
}

export function checkpointProofWithinLimits(proof: CheckpointProof): boolean {
  return (
    Buffer.byteLength(proof.stdoutTail, 'utf8') <= CHECKPOINT_PROOF_TAIL_MAX_BYTES &&
    Buffer.byteLength(proof.stderrTail, 'utf8') <= CHECKPOINT_PROOF_TAIL_MAX_BYTES
  );
}