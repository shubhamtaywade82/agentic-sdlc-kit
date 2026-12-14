// packages/core/src/workflows/review/review-workflow/start.ts
//
// Start a review run: validate the run id, enforce the opt-in independence
// claim before any state exists, then persist the collect-stage state.

import { REVIEW_SCHEMA_VERSION, type Result, type ReviewRunState } from '@agentic-sdlc-kit/contracts';
import { requireIndependentReviewer } from '../../../review/independence.js';
import { validateFeatureId } from '../../tdd-run-store.js';
import { saveReviewRunState } from '../review-run-store.js';
import { emitJournal } from './support.js';
import type { StartReviewInput } from './types.js';

function initialReviewState(input: StartReviewInput, now: string): ReviewRunState {
  return {
    schemaVersion: REVIEW_SCHEMA_VERSION,
    runId: input.runId,
    stage: 'collect',
    baseRef: input.baseRef,
    headRef: input.headRef,
    revision: input.revision,
    files: [...input.files],
    ...(input.specPath !== undefined ? { specPath: input.specPath } : {}),
    scannerRuns: [],
    findings: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function startReviewRun(input: StartReviewInput): Promise<Result<ReviewRunState>> {
  const idCheck = validateFeatureId(input.runId);
  if (!idCheck.ok) return idCheck;
  // §10.1: an enforced independence claim is checked here, before any
  // state exists — a refused review leaves nothing behind.
  if (input.significance !== undefined) {
    const independence = requireIndependentReviewer({
      significance: input.significance,
      ...(input.implementer !== undefined ? { implementer: input.implementer } : {}),
      ...(input.reviewer !== undefined ? { reviewer: input.reviewer } : {}),
    });
    if (!independence.ok) return independence;
  }
  const state = initialReviewState(input, new Date().toISOString());
  await saveReviewRunState(input.projectRoot, state);
  await emitJournal(
    { projectRoot: input.projectRoot, runId: input.runId },
    'review.started',
    { baseRef: input.baseRef, headRef: input.headRef, revision: input.revision, files: input.files.length },
    input.actor,
  );
  return { ok: true, value: state };
}
