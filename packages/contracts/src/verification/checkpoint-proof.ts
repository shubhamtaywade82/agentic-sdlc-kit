// packages/contracts/src/verification/checkpoint-proof.ts
//
// Checkpoint proof contract (WP-AIDLC-CHECKPOINT-PROOF-01).
//
// A checkpoint proof binds a verification command to a source fingerprint,
// command hash, process result, and bounded output. It is verification INPUT:
// it supports a checkpoint or evidence record, but it is never by itself a
// completion verdict, phase evidence, or policy decision.

import { z } from 'zod';

export const CHECKPOINT_PROOF_SCHEMA_VERSION = 1 as const;
export const CHECKPOINT_PROOF_TAIL_MAX_BYTES = 2048 as const;

export const CheckpointProofKindSchema = z.enum(['unit', 'skeleton']);
export type CheckpointProofKind = z.infer<typeof CheckpointProofKindSchema>;

export const CheckpointProofSchema = z
  .strictObject({
    schemaVersion: z.literal(CHECKPOINT_PROOF_SCHEMA_VERSION),
    /** Stable identifier for this proof. */
    id: z.string().min(1),
    /** The checkpoint this proof backs. */
    kind: CheckpointProofKindSchema,
    /** The unit or scope this proof covers. */
    unit: z.string().min(1),
    /** Source fingerprint the proof was captured against. */
    fingerprint: z.string().min(1),
    /** SHA-256 of the exact command that ran. */
    commandSha256: z.string().regex(/^[0-9a-f]{64}$/),
    /** Human-readable command label. */
    commandLabel: z.string().min(1),
    /** When the command started (ISO timestamp). */
    startedAt: z.string().min(1),
    /** When the command finished, or null while running. */
    finishedAt: z.string().min(1).nullable(),
    /** Process exit code, or null if it did not exit normally. */
    exitCode: z.number().int().nullable(),
    /** Process signal, if any. */
    signal: z.string().min(1).nullable(),
    /** Captured stdout byte count. */
    stdoutBytes: z.number().int().nonnegative(),
    /** Captured stderr byte count. */
    stderrBytes: z.number().int().nonnegative(),
    /** SHA-256 of captured stdout. */
    stdoutSha256: z.string().regex(/^[0-9a-f]{64}$/),
    /** SHA-256 of captured stderr. */
    stderrSha256: z.string().regex(/^[0-9a-f]{64}$/),
    /** Bounded stdout tail. */
    stdoutTail: z.string(),
    /** Bounded stderr tail. */
    stderrTail: z.string(),
    /** Spawn or execution error, if any. */
    error: z.string().min(1).nullable(),
    /** Whether source remained unchanged during the proof. */
    evidenceUnchanged: z.boolean(),
    /** Whether the proof has been verified. */
    verified: z.boolean(),
    /** SHA-256 over the canonical proof fields excluding this digest. */
    digest: z.string().regex(/^[0-9a-f]{64}$/),
    limitations: z.array(z.string().min(1)).default([]),
  });

export type CheckpointProof = z.infer<typeof CheckpointProofSchema>;

export const checkpointProofSchema = CheckpointProofSchema;