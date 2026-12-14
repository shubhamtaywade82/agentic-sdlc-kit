// packages/core/src/readiness/verdict.ts
//
// SPEC §10.3 — release readiness as a truth table over supplied facts:
// GO when every mandatory check passes, every required approval is
// recorded, and nothing remains; CONDITIONAL_GO when the only remaining
// conditions are explicitly permitted, documented, and non-blocking;
// NO_GO when any mandatory check or approval fails or is missing, or any
// open condition is not permitted. Manual checks are open conditions,
// never automated PASSes.

import type { ReleaseReadinessVerdict } from '@agentic-sdlc-kit/contracts';

export type { ReleaseReadinessVerdict };

export type ReadinessCheckStatus = 'pass' | 'fail' | 'missing' | 'manual';

export interface ReadinessCheck {
  readonly id: string;
  readonly mandatory: boolean;
  readonly status: ReadinessCheckStatus;
}

export interface ReadinessApproval {
  readonly id: string;
  /** False until the approval is recorded; missing is NO_GO. */
  readonly recorded: boolean;
}

export interface ReadinessInput {
  readonly checks: readonly ReadinessCheck[];
  readonly approvals: readonly ReadinessApproval[];
  /** Condition ids still open (each must be explicitly permitted). */
  readonly openConditions?: readonly string[];
  /** Documented, explicitly permitted, non-blocking condition ids. */
  readonly permittedConditions?: readonly string[];
}


/**
 * The §10.3 truth table. Checks, approvals, and open conditions are
 * facts supplied by the caller; the verdict is deterministic over them
 * and fail-closed: anything not explicitly permitted blocks delivery.
 */
export function releaseReadinessVerdict(input: ReadinessInput): ReleaseReadinessVerdict {
  const permitted = new Set(input.permittedConditions ?? []);
  const open = new Set<string>(input.openConditions ?? []);

  // Mandatory checks: fail or missing ⇒ NO_GO. Manual mandatory checks
  // are recorded distinctly — they become open conditions, never passes.
  for (const check of input.checks) {
    if (check.status === 'fail' || check.status === 'missing') {
      if (check.mandatory) return 'NO_GO';
      open.add(check.id);
      continue;
    }
    if (check.status === 'manual') {
      // A manual optional check is inert; a manual mandatory one is an
      // open condition that must be explicitly permitted.
      if (check.mandatory) open.add(check.id);
    }
  }

  // Required approvals: unrecorded ⇒ NO_GO.
  for (const approval of input.approvals) {
    if (!approval.recorded) return 'NO_GO';
  }

  // Every open condition must be explicitly permitted, documented.
  for (const condition of open) {
    if (!permitted.has(condition)) return 'NO_GO';
  }

  return open.size > 0 ? 'CONDITIONAL_GO' : 'GO';
}
