// packages/core/src/workflows/review/review-workflow/analyze.ts
//
// Analyze transition: record the assessments and route the run to
// `resolve` (blocking findings open) or `verify` (none open).

import { Errors, type Result, type ReviewRunState } from '@agentic-sdlc-kit/contracts';
import { mergeFindingsOwned } from '../finding-ownership.js';
import { summarizeReviewFindings } from '../review-report.js';
import { loadReviewRunState, saveReviewRunState } from '../review-run-store.js';
import { blockSeveritiesFor, emitJournal } from './support.js';
import type { AnalyzeReviewInput } from './types.js';

function analyzedState(
  input: AnalyzeReviewInput,
  state: ReviewRunState,
  findings: ReviewRunState['findings'],
  blockingOpen: number,
): ReviewRunState {
  return {
    ...state,
    stage: blockingOpen > 0 ? 'resolve' : 'verify',
    standardsAssessment: input.standardsAssessment,
    specificationAssessment: input.specificationAssessment,
    findings,
    updatedAt: new Date().toISOString(),
  };
}

export async function recordReviewAnalysis(
  input: AnalyzeReviewInput,
): Promise<Result<ReviewRunState>> {
  const loaded = await loadReviewRunState(input.projectRoot, input.runId);
  if (!loaded.ok) return loaded;
  if (loaded.value.stage === 'collect') {
    return {
      ok: false,
      error: Errors.contractInvalid(`Cannot analyze ${input.runId} before collect completes`),
    };
  }
  const merged = mergeFindingsOwned(loaded.value.findings, input.findings);
  if (!merged.ok) return merged;
  const blockOn = await blockSeveritiesFor(input.projectRoot);
  const summary = summarizeReviewFindings(merged.value, blockOn);
  const next = analyzedState(input, loaded.value, merged.value, summary.blockingOpen);
  await saveReviewRunState(input.projectRoot, next);
  await emitJournal(
    { projectRoot: input.projectRoot, runId: input.runId },
    'review.analyzed',
    { blockingOpen: summary.blockingOpen, confirmedOpen: summary.confirmedOpen },
    input.actor,
  );
  return { ok: true, value: next };
}
