// packages/contracts/src/work/evidence-envelope.ts
//
// Universal work model — CT-14: evidence envelope.
//
// `EvidenceEnvelope` records what was actually done during work execution:
// what ran, what output was produced, what limitations were found, and
// when it was recorded. It is the audit trail that backs completion
// claims — never fabricated, always traceable to source.

import { z } from 'zod';
import { CheckpointProofSchema } from '../verification/checkpoint-proof.js';

const SCHEMA_VERSION = 1 as const;

const timestamp = z.string().min(1);
const identifier = z.string().min(1);

/** A single piece of evidence — what was checked, what was found. */
export const EvidenceRecordSchema = z.strictObject({
  id: identifier,
  type: z.enum([
    'check',
    'test-run',
    'build',
    'lint',
    'typecheck',
    'security-scan',
    'citation',
    'source-reference',
    'runtime-observation',
    'finding',
    'approval',
  ]),
  /** What was checked or produced. */
  subject: z.string().min(1),
  /** The result — PASS/FAIL/UNKNOWN or free-form output. */
  result: z.unknown(),
  /** Whether this evidence supports a completion claim. */
  supportsCompletion: z.boolean().default(false),
  /** Source repository, if applicable. */
  repository: z.string().min(1).optional(),
  /** Git revision at the time of this evidence. */
  revision: z.string().min(1).optional(),
  /** Fingerprint of what was checked, for staleness detection. */
  fingerprint: z.string().min(1).optional(),
  /** Checkpoint proof supporting this evidence, if any. Verification input only. */
  checkpointProof: CheckpointProofSchema.optional(),
  /** Limitations of this evidence — what it does not cover. */
  limitations: z.array(z.string().min(1)).default([]),
  /** When this evidence was recorded. */
  recordedAt: timestamp,
});
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;

/** The evidence envelope — complete audit trail for a work request. */
export const EvidenceEnvelopeSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** The request this evidence belongs to. */
  requestId: identifier,
  /** All evidence records collected during this work. */
  records: z.array(EvidenceRecordSchema).default([]),
  /** Overall completion verdict — PASS/FAIL/UNKNOWN, or null if incomplete. */
  verdict: z.enum(['pass', 'fail', 'unknown']).nullable().default(null),
  /** Human-readable summary of what was done. */
  summary: z.string().min(1),
  /** Limitations — what the environment could not verify. */
  limitations: z.array(z.string().min(1)).default([]),
  /** Whether any human approval was required and obtained. */
  approvalsObtained: z.array(identifier).default([]),
  /** When this envelope was last updated. */
  updatedAt: timestamp,
});
export type EvidenceEnvelope = z.infer<typeof EvidenceEnvelopeSchema>;

export const evidenceEnvelopeSchema = EvidenceEnvelopeSchema;
