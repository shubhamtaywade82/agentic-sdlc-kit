// packages/core/src/workflows/review/review-workflow/finalize.ts
//
// Verify-and-finalize transition: run the review gate, promote verified
// fixes, persist the report, and mark the run completed.

import {
  REVIEW_SCHEMA_VERSION,
  type Result,
  type ReviewReport,
  type ReviewRunState,
  type ReviewSeverity,
} from '@agentic-sdlc-kit/contracts';
import { promoteVerifiedFixes } from '../finding-ownership.js';
import { formatReviewMarkdown, summarizeReviewFindings } from '../review-report.js';
import { loadReviewRunState, saveReviewReportFiles, saveReviewRunState } from '../review-run-store.js';
import { validateReadyForVerify } from './gate.js';
import { blockSeveritiesFor, emitJournal } from './support.js';
import type { VerifyReviewInput } from './types.js';

function buildReviewReport(
  state: ReviewRunState,
  findings: ReviewReport['findings'],
  blockOn: readonly ReviewSeverity[],
  now: string,
): ReviewReport {
  return {
    schemaVersion: REVIEW_SCHEMA_VERSION,
    runId: state.runId,
    baseRef: state.baseRef,
    headRef: state.headRef,
    revision: state.revision,
    scope: state.files,
    standardsAssessment: state.standardsAssessment ?? 'Assessed.',
    specificationAssessment: state.specificationAssessment ?? 'No specification provided.',
    scannerRuns: state.scannerRuns,
    ...(state.codeIntelProvenance ? { codeIntelProvenance: state.codeIntelProvenance } : {}),
    ...(state.ciEvidence ? { ciEvidence: state.ciEvidence } : {}),
    findings,
    summary: summarizeReviewFindings(findings, blockOn),
    status: 'passed',
    generatedAt: now,
  };
}

function finalizedPayload(state: ReviewRunState): Record<string, unknown> {
  return {
    status: 'passed',
    revision: state.revision,
    fingerprint: state.contentFingerprint,
    findings: state.findings.length,
  };
}

export async function finalizeReviewRun(input: VerifyReviewInput): Promise<Result<ReviewReport>> {
  const loaded = await loadReviewRunState(input.projectRoot, input.runId);
  if (!loaded.ok) return loaded;
  const state = loaded.value;
  const blockOn = await blockSeveritiesFor(input.projectRoot);
  const summary = summarizeReviewFindings(state.findings, blockOn);
  const ready = validateReadyForVerify(
    state,
    input.currentRevision,
    input.currentFingerprint,
    summary.blockingOpen,
  );
  if (!ready.ok) return ready;

  const now = new Date().toISOString();
  const findings = promoteVerifiedFixes(state.findings, input.currentFingerprint);
  const report = buildReviewReport(state, findings, blockOn, now);
  await saveReviewReportFiles(input.projectRoot, report, formatReviewMarkdown(report));
  await saveReviewRunState(input.projectRoot, { ...state, findings, stage: 'completed', updatedAt: now });
  await emitJournal(
    { projectRoot: input.projectRoot, runId: state.runId },
    'review.finalized',
    finalizedPayload(state),
    input.actor,
  );
  return { ok: true, value: report };
}
