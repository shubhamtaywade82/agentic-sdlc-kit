// packages/contracts/src/work/verification-claim.ts
//
// Universal work orchestration — contract and integration claims (D5-PLN-02).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const ClaimTypeSchema = z.enum(['component', 'integration']);
export type ClaimType = z.infer<typeof ClaimTypeSchema>;

export const ClaimStatusSchema = z.enum(['unverified', 'verified', 'failed']);
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;

export const VerificationClaimSchema = z.strictObject({
  /** Claim id. */
  id: z.string().min(1),
  /** Component or integration target id. */
  targetId: z.string().min(1),
  /** Claim type. */
  type: ClaimTypeSchema,
  /** Current status. */
  status: ClaimStatusSchema,
  /** Evidence references supporting the claim. */
  evidence: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type VerificationClaim = z.infer<typeof VerificationClaimSchema>;

export const ClaimEvaluationSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Component-level claims. */
  componentClaims: z.array(VerificationClaimSchema).default([]),
  /** Integration-level claims. */
  integrationClaims: z.array(VerificationClaimSchema).default([]),
  /** Whether integration completion is supported by integration evidence. */
  integrationSupported: z.boolean(),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ClaimEvaluation = z.infer<typeof ClaimEvaluationSchema>;

export const verificationClaimSchema = VerificationClaimSchema;
export const claimEvaluationSchema = ClaimEvaluationSchema;
export const claimTypeSchema = ClaimTypeSchema;
export const claimStatusSchema = ClaimStatusSchema;
