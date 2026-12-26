// packages/core/src/workflows/review/review-workflow/resolve.ts
//
// Resolve transition: record a fix (pending verification against the
// reviewed content) or a waiver (human only), then route the run.

import {
  Errors,
  ReviewFindingSchema,
  type Result,
  type ReviewFinding,
  type ReviewRunState,
  type ReviewSeverity,
} from '@agentic-sdlc-kit/contracts';
import { inSessionRoute } from '../../../approval/in-session.js';
import { summarizeReviewFindings } from '../review-report.js';
import { loadReviewRunState, saveReviewRunState } from '../review-run-store.js';
import { blockSeveritiesFor, emitJournal } from './support.js';
import type { ResolveReviewInput } from './types.js';

// A fix stays pending until a later collection records different content (see finding-ownership).
function updateResolvedFinding(
  finding: ReviewFinding,
  input: ResolveReviewInput,
  reviewedFingerprint: string | undefined,
): Result<ReviewFinding> {
  const candidate = {
    ...finding,
    disposition: input.disposition === 'waived' ? 'waived' : 'fixed-pending-verify',
    ...(input.disposition === 'waived'
      ? { waiverReason: input.waiverReason, waivedBy: input.actor?.kind === 'agent' ? 'agent' : 'human' }
      : { fixedAtFingerprint: reviewedFingerprint }),
  };
  const parsed = ReviewFindingSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(parsed.error.message) };
  }
  return { ok: true, value: parsed.data };
}

/**
 * ADR-0021: a host that declares itself is an agent, and an undeclared invocation is a human.
 * An agent may fix a finding; it may not accept the risk of leaving one open. A waiver with no
 * actor is refused too: the rule fails closed rather than relying on every caller to pass one.
 */
function refuseNonHumanWaiver(input: ResolveReviewInput): Result<ReviewRunState> | null {
  if (input.disposition !== 'waived' || input.actor?.kind === 'human') return null;
  return {
    ok: false,
    error: Errors.verificationFailed(
      `waiver.requires-human: finding ${input.findingId} can be waived only by a human; ` +
        `a ${input.actor?.kind ?? 'unidentified'} actor may fix it or leave it open. ` +
        inSessionRoute(['review', input.runId, 'resolve', input.findingId, '--waive', '--reason', '<your reason>'], 'kit_review_waive'),
    ),
  };
}

function resolvedState(
  state: ReviewRunState,
  idx: number,
  updated: ReviewFinding,
  blockOn: readonly ReviewSeverity[],
): ReviewRunState {
  const findings = state.findings.map((f, i) => (i === idx ? updated : f));
  const summary = summarizeReviewFindings(findings, blockOn);
  return {
    ...state,
    stage: summary.blockingOpen > 0 ? 'resolve' : 'verify',
    findings,
    updatedAt: new Date().toISOString(),
  };
}

/** A fix must name the reviewed content; without a recorded fingerprint it cannot be verified later. */
function refuseUnfingerprintedFix(
  input: ResolveReviewInput,
  state: ReviewRunState,
): Result<ReviewRunState> | null {
  if (input.disposition !== 'fixed' || state.contentFingerprint !== undefined) return null;
  return {
    ok: false,
    error: Errors.verificationFailed(
      `FINGERPRINT_MISSING: review ${input.runId} recorded no content fingerprint; run collect again before resolving a fix`,
    ),
  };
}

export async function resolveReviewFinding(
  input: ResolveReviewInput,
): Promise<Result<ReviewRunState>> {
  const refusal = refuseNonHumanWaiver(input);
  if (refusal !== null) return refusal;
  const loaded = await loadReviewRunState(input.projectRoot, input.runId);
  if (!loaded.ok) return loaded;
  const state = loaded.value;
  const idx = state.findings.findIndex((f) => f.id === input.findingId);
  if (idx === -1) {
    return { ok: false, error: Errors.contractInvalid(`Finding '${input.findingId}' not found`) };
  }
  const unfingerprinted = refuseUnfingerprintedFix(input, state);
  if (unfingerprinted !== null) return unfingerprinted;
  const updated = updateResolvedFinding(state.findings[idx]!, input, state.contentFingerprint);
  if (!updated.ok) return updated;
  const blockOn = await blockSeveritiesFor(input.projectRoot);
  const next = resolvedState(state, idx, updated.value, blockOn);
  await saveReviewRunState(input.projectRoot, next);
  await emitJournal(
    { projectRoot: input.projectRoot, runId: input.runId },
    'review.resolved',
    { findingId: input.findingId, disposition: input.disposition, authorization: input.authorization ?? null },
    input.actor,
  );
  return { ok: true, value: next };
}
