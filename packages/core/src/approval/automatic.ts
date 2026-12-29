// The one place that says Kit may decide something itself (ADR-0062). It needs the mode on, a plain
// approval, cited evidence that holds, and nothing blocking: no failed, missing or stale check and no
// conflicting source. Anything else goes to the user.

import { randomUUID } from 'node:crypto';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import { askKindOf } from './ask-kinds.js';
import { readAutonomy } from './autonomy-policy.js';
import { checkEvidence, type EvidenceRef } from './evidence.js';

export interface AutomaticBasisInput {
  readonly sources: readonly string[];
  readonly reason: string;
  /** Sources that say otherwise. Any entry sends the decision to the user. */
  readonly conflicts?: readonly string[];
}

/** How an automatic decision is recorded: what was decided, why, and the files it rested on. */
export interface AutomaticAuthorization {
  readonly mechanism: 'autonomous-policy';
  readonly trustLevel: 'automatic';
  readonly requestId: string;
  readonly outcome: 'accept';
  readonly operation: string;
  readonly reason: string;
  readonly basis: readonly EvidenceRef[];
}

export type AutomaticAssessment =
  | { readonly ok: true; readonly authorization: AutomaticAuthorization }
  | { readonly ok: false; readonly reasons: readonly string[] };

export interface AutomaticRequest {
  readonly operation: string;
  readonly basis: AutomaticBasisInput;
  /** What the checks of this decision's target say against it. */
  readonly blockers: readonly string[];
}

/** Whether Kit decides this kind of question itself here. */
export function decidesItself(projectRoot: string, operation: string): boolean {
  return askKindOf(operation) === 'approval' && readAutonomy(projectRoot).enabled;
}

export async function assessAutomatic(projectRoot: string, request: AutomaticRequest): Promise<AutomaticAssessment> {
  const { operation, basis, blockers } = request;
  if (!decidesItself(projectRoot, operation)) return { ok: false, reasons: ['this is the user’s to decide'] };
  const conflicts = (basis.conflicts ?? []).map((conflict) => `sources conflict: ${conflict}`);
  const evidence = await checkEvidence(projectRoot, basis.sources);
  const reasons = [...blockers, ...conflicts, ...(evidence.ok ? [] : evidence.reasons)];
  if (!evidence.ok || reasons.length > 0) return { ok: false, reasons };
  return {
    ok: true,
    authorization: {
      mechanism: 'autonomous-policy',
      trustLevel: 'automatic',
      requestId: randomUUID(),
      outcome: 'accept',
      operation,
      reason: basis.reason,
      basis: evidence.refs,
    },
  };
}

const refused = (operation: string, why: string): Result<never> => ({
  ok: false,
  error: Errors.verificationFailed(
    `AUTOMATIC_REFUSED: ${operation} cannot be recorded as automatic: ${why}. Nothing was changed; ask the user.`,
  ),
});

function claimed(authorization: unknown, operation: string): AutomaticAuthorization | null {
  const claim = authorization as Partial<AutomaticAuthorization> | undefined;
  if (claim?.trustLevel !== 'automatic' || claim.operation !== operation) return null;
  return Array.isArray(claim.basis) && claim.basis.length > 0 ? (claim as AutomaticAuthorization) : null;
}

/**
 * The check every writer makes before it records a decision under the kit's own name. It does not take the
 * caller's word: the mode, the blockers and each cited file are read again. Null when it may record.
 */
export async function automaticRefusal(
  projectRoot: string,
  operation: string,
  authorization: unknown,
  blockers: readonly string[] = [],
): Promise<Result<never> | null> {
  if (!decidesItself(projectRoot, operation)) return refused(operation, 'autonomous mode does not cover it here');
  if (blockers.length > 0) return refused(operation, blockers.join('; '));
  const claim = claimed(authorization, operation);
  if (claim === null) return refused(operation, 'no assessed evidence came with it');
  const evidence = await checkEvidence(projectRoot, claim.basis.map((ref) => ref.path));
  if (!evidence.ok) return refused(operation, evidence.reasons.join('; '));
  const same = evidence.refs.every((ref, i) => ref.sha256 === claim.basis[i]!.sha256);
  return same ? null : refused(operation, 'a cited source changed after it was assessed');
}
