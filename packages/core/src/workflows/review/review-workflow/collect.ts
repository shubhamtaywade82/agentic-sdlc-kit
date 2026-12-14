// packages/core/src/workflows/review/review-workflow/collect.ts
//
// Collect transition: merge scanner findings into the run and move it to
// the analyze stage.

import type { Result, ReviewRunState } from '@agentic-sdlc-kit/contracts';
import { mergeFindingsOwned } from '../finding-ownership.js';
import { loadReviewRunState, saveReviewRunState } from '../review-run-store.js';
import { emitJournal } from './support.js';
import type { CollectReviewInput } from './types.js';

export async function recordReviewCollection(
  input: CollectReviewInput,
): Promise<Result<ReviewRunState>> {
  const loaded = await loadReviewRunState(input.projectRoot, input.runId);
  if (!loaded.ok) return loaded;
  const merged = mergeFindingsOwned(loaded.value.findings, input.findings);
  if (!merged.ok) return merged;
  const next: ReviewRunState = {
    ...loaded.value,
    stage: 'analyze',
    scannerRuns: [...input.scannerRuns],
    findings: merged.value,
    ...(input.codeIntelProvenance !== undefined
      ? { codeIntelProvenance: input.codeIntelProvenance }
      : {}),
    ...(input.contentFingerprint !== undefined ? { contentFingerprint: input.contentFingerprint } : {}),
    updatedAt: new Date().toISOString(),
  };
  await saveReviewRunState(input.projectRoot, next);
  await emitJournal(
    { projectRoot: input.projectRoot, runId: input.runId },
    'review.collected',
    { scanners: input.scannerRuns.length, findings: next.findings.length },
    input.actor,
  );
  return { ok: true, value: next };
}
