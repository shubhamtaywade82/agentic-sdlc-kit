// packages/core/src/review/independence.ts
//
// SPEC §10.1 — reviewer independence for significant changes. The
// implementer and the reviewer must be different agents or models; an
// undeclared identity cannot prove independence and fails closed.

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export type ChangeSignificance = 'minor' | 'significant';

/** Declared identity of an agent or model, per the host's journal actor. */
export interface ReviewerIdentity {
  readonly agentId?: string;
  readonly model?: string;
}

export interface IndependenceInput {
  readonly significance: ChangeSignificance;
  readonly implementer?: ReviewerIdentity;
  readonly reviewer?: ReviewerIdentity;
}

/**
 * SPEC §10.1: for significant changes the reviewer must be a different
 * agent or model from the implementer. Independence that cannot be
 * proven (either identity undeclared, or declared empty) fails closed —
 * a missing identity is never permission. Minor changes never require
 * identity.
 */
export function requireIndependentReviewer(input: IndependenceInput): Result<true> {
  if (input.significance !== 'significant') {
    return { ok: true, value: true };
  }

  const implementer = input.implementer;
  const reviewer = input.reviewer;
  const declared = (id: ReviewerIdentity | undefined): id is ReviewerIdentity =>
    id !== undefined &&
    ((id.agentId ?? '').trim() !== '' || (id.model ?? '').trim() !== '');

  if (!declared(implementer) || !declared(reviewer)) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        'Reviewer independence cannot be proven for a significant change: ' +
          'the implementer and reviewer identities must both be declared (SPEC §10.1)',
      ),
    };
  }

  const sameAgent = (implementer.agentId ?? '') === (reviewer.agentId ?? '');
  const sameModel = (implementer.model ?? '') === (reviewer.model ?? '');
  if (sameAgent && sameModel) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Reviewer independence refused for a significant change: the reviewer is the ` +
          `same lineage as the implementer (agent '${reviewer.agentId ?? ''}', model ` +
          `'${reviewer.model ?? ''}') — use a different reviewer agent or model (SPEC §10.1)`,
      ),
    };
  }
  return { ok: true, value: true };
}
