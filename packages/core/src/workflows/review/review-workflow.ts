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

function mergeFindings(
  existing: readonly ReviewFinding[],
  incoming: readonly ReviewFinding[],
): ReviewFinding[] {
  const byId = new Map<string, ReviewFinding>();
  for (const f of existing) byId.set(f.id, f);
  for (const f of incoming) byId.set(f.id, f);
  return [...byId.values()];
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
  const next: ReviewRunState = {
    ...loaded.value,
    stage: 'analyze',
    scannerRuns: [...input.scannerRuns],
    findings: mergeFindings(loaded.value.findings, input.findings),
    ...(input.codeIntelProvenance !== undefined
      ? { codeIntelProvenance: input.codeIntelProvenance }
      : {}),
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
  const merged = mergeFindings(loaded.value.findings, input.findings);
  const blockOn = await blockSeveritiesFor(input.projectRoot);
  const summary = summarizeReviewFindings(merged, blockOn);
  const next: ReviewRunState = {
    ...loaded.value,
    stage: summary.blockingOpen > 0 ? 'resolve' : 'verify',
    standardsAssessment: input.standardsAssessment,
    specificationAssessment: input.specificationAssessment,
    findings: merged,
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
): Result<ReviewFinding> {
  const candidate = {
    ...finding,
    disposition: input.disposition,
    ...(input.disposition === 'waived'
      ? { waiverReason: input.waiverReason, waivedBy: input.actor?.kind === 'agent' ? 'agent' : 'human' }
      : {}),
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
  const loaded = await loadReviewRunState(input.projectRoot, input.runId);
  if (!loaded.ok) return loaded;
  const idx = loaded.value.findings.findIndex((f) => f.id === input.findingId);
  if (idx === -1) {
    return { ok: false, error: Errors.contractInvalid(`Finding '${input.findingId}' not found`) };
  }
  const updated = updateResolvedFinding(loaded.value.findings[idx]!, input);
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

function validateReadyForVerify(
  state: ReviewRunState,
  currentRevision: string,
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
  const ready = validateReadyForVerify(state, input.currentRevision, summary.blockingOpen);
  if (!ready.ok) return ready;

  const now = new Date().toISOString();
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
    findings: state.findings,
    summary,
    status: 'passed',
    generatedAt: now,
  };
  await saveReviewReportFiles(input.projectRoot, report, formatReviewMarkdown(report));
  await saveReviewRunState(input.projectRoot, { ...state, stage: 'completed', updatedAt: now });
  await emitJournal(
    input.projectRoot,
    state.runId,
    'review.finalized',
    { status: 'passed', revision: state.revision, findings: state.findings.length },
    input.actor,
  );
  return { ok: true, value: report };
}
