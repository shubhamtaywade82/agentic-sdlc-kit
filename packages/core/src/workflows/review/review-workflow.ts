// packages/core/src/workflows/review/review-workflow.ts
//
// Evidence-gated review workflow state machine (ADR-ECO-008):
//   start -> collect -> analyze -> resolve -> verify -> completed.
// Refuses completion on open blocking findings or stale git revisions.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  REVIEW_SCHEMA_VERSION,
  ReviewFindingSchema,
  type CodeIntelProvenance,
  type JournalActor,
  type JournalEventKind,
  type ProjectProfile,
  type Result,
  type ReviewFinding,
  type ReviewReport,
  type ReviewRunState,
  type ReviewSeverity,
  type ScannerRunSummary,
} from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml } from '../../project-profile/serializer.js';
import { appendJournalEvent } from '../journal.js';
import { validateFeatureId } from '../tdd-run-store.js';
import { requireIndependentReviewer, type ChangeSignificance, type ReviewerIdentity } from '../../review/independence.js';
import { formatReviewMarkdown, summarizeReviewFindings } from './review-report.js';
import {
  mergeFindingsOwned,
  promoteVerifiedFixes,
  unverifiedFixes,
} from './finding-ownership.js';
import {
  loadReviewRunState,
  saveReviewReportFiles,
  saveReviewRunState,
} from './review-run-store.js';

export interface StartReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly revision: string;
  readonly files: readonly string[];
  readonly specPath?: string;
  readonly actor?: JournalActor;
  /**
   * SPEC §10.1 opt-in: declaring `significant` turns on the independence
   * gate — the implementer and reviewer identities must then be declared
   * and differ in agent or model. Undeclared callers keep the current
   * behavior (hosts opt in; the review contract is enforced where it is
   * declared).
   */
  readonly significance?: ChangeSignificance;
  readonly implementer?: ReviewerIdentity;
  readonly reviewer?: ReviewerIdentity;
}

export interface CollectReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly scannerRuns: readonly ScannerRunSummary[];
  readonly findings: readonly ReviewFinding[];
  readonly codeIntelProvenance?: CodeIntelProvenance;
  /** Digest of the reviewed content, computed by the caller at collect time. */
  readonly contentFingerprint?: string;
  readonly actor?: JournalActor;
}

export interface AnalyzeReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly standardsAssessment: string;
  readonly specificationAssessment: string;
  readonly findings: readonly ReviewFinding[];
  readonly actor?: JournalActor;
}

export interface ResolveReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly findingId: string;
  readonly disposition: 'fixed' | 'waived';
  readonly waiverReason?: string;
  readonly actor?: JournalActor;
}

export interface VerifyReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly currentRevision: string;
  /** Digest of the content as it is now; must equal the fingerprint recorded at collect. */
  readonly currentFingerprint: string;
  readonly actor?: JournalActor;
}

async function emitJournal(
  projectRoot: string,
  runId: string,
  kind: JournalEventKind,
  payload: Record<string, unknown>,
  actor?: JournalActor,
): Promise<void> {
  const res = await appendJournalEvent(projectRoot, {
    featureId: runId,
    kind,
    actor: actor ?? { kind: 'human' },
    payload,
  });
  void res;
}

async function blockSeveritiesFor(projectRoot: string): Promise<readonly ReviewSeverity[]> {
  try {
    const yaml = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
    const parsed: Result<ProjectProfile> = parseProfileFromYaml(yaml);
    if (parsed.ok && parsed.value.review) return parsed.value.review.blockOn;
  } catch {
    // Missing profile falls back to conservative default blocking severities.
  }
  return ['P0', 'P1'];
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
  const now = new Date().toISOString();
  const state: ReviewRunState = {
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
  await saveReviewRunState(input.projectRoot, state);
  await emitJournal(
    input.projectRoot,
    input.runId,
    'review.started',
    { baseRef: input.baseRef, headRef: input.headRef, revision: input.revision, files: input.files.length },
    input.actor,
  );
  return { ok: true, value: state };
}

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
    input.projectRoot,
    input.runId,
    'review.collected',
    { scanners: input.scannerRuns.length, findings: next.findings.length },
    input.actor,
  );
  return { ok: true, value: next };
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
  const next: ReviewRunState = {
    ...loaded.value,
    stage: summary.blockingOpen > 0 ? 'resolve' : 'verify',
    standardsAssessment: input.standardsAssessment,
    specificationAssessment: input.specificationAssessment,
    findings: merged.value,
    updatedAt: new Date().toISOString(),
  };
  await saveReviewRunState(input.projectRoot, next);
  await emitJournal(
    input.projectRoot,
    input.runId,
    'review.analyzed',
    { blockingOpen: summary.blockingOpen, confirmedOpen: summary.confirmedOpen },
    input.actor,
  );
  return { ok: true, value: next };
}

function updateResolvedFinding(
  finding: ReviewFinding,
  input: ResolveReviewInput,
  reviewedFingerprint: string | undefined,
): Result<ReviewFinding> {
  // A fix stays pending until a later collection records different content (see finding-ownership).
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

export async function resolveReviewFinding(
  input: ResolveReviewInput,
): Promise<Result<ReviewRunState>> {
  // ADR-0021: a host that declares itself is an agent, and an undeclared invocation is a human.
  // An agent may fix a finding; it may not accept the risk of leaving one open. A waiver with no
  // actor is refused too: the rule fails closed rather than relying on every caller to pass one.
  if (input.disposition === 'waived' && input.actor?.kind !== 'human') {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `waiver.requires-human: finding ${input.findingId} can be waived only by a human; ` +
          `a ${input.actor?.kind ?? 'unidentified'} actor may fix it or leave it open`,
      ),
    };
  }
  const loaded = await loadReviewRunState(input.projectRoot, input.runId);
  if (!loaded.ok) return loaded;
  const idx = loaded.value.findings.findIndex((f) => f.id === input.findingId);
  if (idx === -1) {
    return { ok: false, error: Errors.contractInvalid(`Finding '${input.findingId}' not found`) };
  }
  const reviewedFingerprint = loaded.value.contentFingerprint;
  if (input.disposition === 'fixed' && reviewedFingerprint === undefined) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `FINGERPRINT_MISSING: review ${input.runId} recorded no content fingerprint; run collect again before resolving a fix`,
      ),
    };
  }
  const updated = updateResolvedFinding(loaded.value.findings[idx]!, input, reviewedFingerprint);
  if (!updated.ok) return updated;
  const findings = loaded.value.findings.map((f, i) => (i === idx ? updated.value : f));
  const blockOn = await blockSeveritiesFor(input.projectRoot);
  const summary = summarizeReviewFindings(findings, blockOn);
  const next: ReviewRunState = {
    ...loaded.value,
    stage: summary.blockingOpen > 0 ? 'resolve' : 'verify',
    findings,
    updatedAt: new Date().toISOString(),
  };
  await saveReviewRunState(input.projectRoot, next);
  await emitJournal(
    input.projectRoot,
    input.runId,
    'review.resolved',
    { findingId: input.findingId, disposition: input.disposition },
    input.actor,
  );
  return { ok: true, value: next };
}

/**
 * A required scanner blocks when it did not complete: it was skipped (missing executable, spawn
 * error) or it failed without producing findings (timeout, truncated or malformed output, crash).
 * A scanner that ran and reported findings is handled by the findings gate, not this one.
 */
function blockingScannerRuns(runs: readonly ScannerRunSummary[]): ScannerRunSummary[] {
  return runs.filter(
    (r) =>
      r.required !== false &&
      (r.status === 'skipped' || (r.status === 'failed' && r.findingCount === 0)),
  );
}

function validateReadyForVerify(
  state: ReviewRunState,
  currentRevision: string,
  currentFingerprint: string,
  blockingOpen: number,
): Result<true> {
  if (state.stage === 'collect' || state.stage === 'analyze') {
    return { ok: false, error: Errors.verificationFailed(`Review ${state.runId} has not completed analysis`) };
  }
  if (state.revision !== currentRevision) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `REVISION_MISMATCH: review ${state.runId} pinned ${state.revision}, current HEAD is ${currentRevision}`,
      ),
    };
  }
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
  const pendingFixes = unverifiedFixes(state.findings, state.contentFingerprint);
  if (pendingFixes.length > 0) {
    const ids = pendingFixes.map((f) => f.id).join(', ');
    return {
      ok: false,
      error: Errors.verificationFailed(
        `FIX_UNVERIFIED: finding(s) [${ids}] were fixed against the reviewed content; change the code, then collect and analyze again`,
      ),
    };
  }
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
  if (blockingOpen > 0) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `Review ${state.runId} blocked by ${blockingOpen} open confirmed blocking finding(s)`,
      ),
    };
  }
  return { ok: true, value: true };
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
  const report: ReviewReport = {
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
    findings,
    summary: summarizeReviewFindings(findings, blockOn),
    status: 'passed',
    generatedAt: now,
  };
  await saveReviewReportFiles(input.projectRoot, report, formatReviewMarkdown(report));
  await saveReviewRunState(input.projectRoot, { ...state, findings, stage: 'completed', updatedAt: now });
  await emitJournal(
    input.projectRoot,
    state.runId,
    'review.finalized',
    {
      status: 'passed',
      revision: state.revision,
      fingerprint: state.contentFingerprint,
      findings: state.findings.length,
    },
    input.actor,
  );
  return { ok: true, value: report };
}
