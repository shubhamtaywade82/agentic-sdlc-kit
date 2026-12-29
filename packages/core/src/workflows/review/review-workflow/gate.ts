// packages/core/src/workflows/review/review-workflow/gate.ts
//
// The review gate (ADR-ECO-008). A review passes only when it analysed the
// exact revision and content now present, every fix is verified against
// that content, every required scanner completed, and no confirmed
// blocking finding is open. The checks run in a fixed order and the first
// refusal wins. Pure: no I/O.

import {
  Errors,
  type Result,
  type ReviewRunState,
  type ScannerRunSummary,
} from '@agentic-sdlc-kit/contracts';
import { unverifiedFixes } from '../finding-ownership.js';

/**
 * A required scanner blocks when it did not complete: it was skipped (missing executable, spawn
 * error) or it failed without producing findings (timeout, truncated or malformed output, crash).
 * A scanner that ran and reported findings is handled by the findings gate, not this one.
 */
export function blockingScannerRuns(runs: readonly ScannerRunSummary[]): ScannerRunSummary[] {
  return runs.filter(
    (r) =>
      r.required !== false &&
      (r.status === 'skipped' || (r.status === 'failed' && r.findingCount === 0)),
  );
}

function checkAnalysisComplete(state: ReviewRunState): Result<true> {
  if (state.stage === 'collect' || state.stage === 'analyze') {
    return { ok: false, error: Errors.verificationFailed(`Review ${state.runId} has not completed analysis`) };
  }
  return { ok: true, value: true };
}

function checkRevisionPinned(state: ReviewRunState, currentRevision: string): Result<true> {
  if (state.revision !== currentRevision) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `REVISION_MISMATCH: review ${state.runId} pinned ${state.revision}, current HEAD is ${currentRevision}`,
      ),
    };
  }
  return { ok: true, value: true };
}

/** Returns the recorded fingerprint, narrowed to a string, when it exists and matches. */
function checkContentPinned(state: ReviewRunState, currentFingerprint: string): Result<string> {
  if (state.contentFingerprint === undefined) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `FINGERPRINT_MISSING: review ${state.runId} recorded no content fingerprint; run collect again`,
      ),
    };
  }
  if (state.contentFingerprint !== currentFingerprint) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `CONTENT_CHANGED: review ${state.runId} reviewed different content than is present now; ` +
          'run collect and analyze again',
      ),
    };
  }
  return { ok: true, value: state.contentFingerprint };
}

function checkFixesVerified(state: ReviewRunState, fingerprint: string): Result<true> {
  const pendingFixes = unverifiedFixes(state.findings, fingerprint);
  if (pendingFixes.length > 0) {
    const ids = pendingFixes.map((f) => f.id).join(', ');
    return {
      ok: false,
      error: Errors.verificationFailed(
        `FIX_UNVERIFIED: finding(s) [${ids}] were fixed against the reviewed content; change the code, then collect and analyze again`,
      ),
    };
  }
  return { ok: true, value: true };
}

function checkRequiredScanners(state: ReviewRunState): Result<true> {
  const failedRequired = blockingScannerRuns(state.scannerRuns);
  if (failedRequired.length > 0) {
    const names = failedRequired.map((r) => `${r.scannerId}=${r.status}`).join(', ');
    return {
      ok: false,
      error: Errors.verificationFailed(
        `SCANNER_REQUIRED: required scanner(s) did not pass [${names}]; a missing or failing required scanner is never a pass`,
      ),
    };
  }
  return { ok: true, value: true };
}

function checkNoBlockingOpen(runId: string, blockingOpen: number): Result<true> {
  if (blockingOpen > 0) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Review ${runId} blocked by ${blockingOpen} open confirmed blocking finding(s)`,
      ),
    };
  }
  return { ok: true, value: true };
}

export function validateReadyForVerify(
  state: ReviewRunState,
  currentRevision: string,
  currentFingerprint: string,
  blockingOpen: number,
): Result<true> {
  const stage = checkAnalysisComplete(state);
  if (!stage.ok) return stage;
  const revision = checkRevisionPinned(state, currentRevision);
  if (!revision.ok) return revision;
  const content = checkContentPinned(state, currentFingerprint);
  if (!content.ok) return content;
  const fixes = checkFixesVerified(state, content.value);
  if (!fixes.ok) return fixes;
  const scanners = checkRequiredScanners(state);
  if (!scanners.ok) return scanners;
  return checkNoBlockingOpen(state.runId, blockingOpen);
}
