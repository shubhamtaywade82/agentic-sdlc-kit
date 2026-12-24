// packages/core/src/work/verification-claim.ts
//
// Universal work orchestration — contract and integration claims (D5-PLN-02).

import type {
  ClaimEvaluation,
  VerificationClaim,
} from '@agentic-sdlc-kit/contracts';
import { claimEvaluationSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface EvaluateClaimsInput {
  readonly componentClaims: readonly VerificationClaim[];
  readonly integrationClaims: readonly VerificationClaim[];
  readonly integrationEvidence: readonly string[];
  readonly limitations?: readonly string[];
}

/**
 * Evaluate claims: component claims stand on their own evidence; integration
 * claims are supported only when integration evidence is present. A component
 * pass alone never satisfies an integration claim.
 */
export function evaluateClaims(input: EvaluateClaimsInput): Result<ClaimEvaluation> {
  const integrationSupported = input.integrationEvidence.length > 0;

  const integrationClaims = input.integrationClaims.map((c) => {
    if (c.type !== 'integration') return c;
    if (c.status === 'verified' && !integrationSupported) {
      return { ...c, status: 'unverified' as const, limitations: [...c.limitations, 'Integration completion requires integration evidence'] };
    }
    return c;
  });

  const candidate: ClaimEvaluation = {
    schemaVersion: 1,
    componentClaims: [...input.componentClaims],
    integrationClaims,
    integrationSupported,
    limitations: [...(input.limitations ?? [])],
  };

  const parsed = claimEvaluationSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`claim evaluation invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}

/**
 * Whether a single component claim is verified.
 */
export function isComponentClaimVerified(claim: VerificationClaim): boolean {
  return claim.type === 'component' && claim.status === 'verified';
}
