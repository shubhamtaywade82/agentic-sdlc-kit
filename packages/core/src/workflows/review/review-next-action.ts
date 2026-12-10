// packages/core/src/workflows/review/review-next-action.ts
//
// Host-driven protocol computation (ADR-0021) for first-class review runs.

import { promises as fs } from 'node:fs';
import {
  NEXT_ACTION_SCHEMA_VERSION,
  type NextAction,
  type NextRequiredAction,
  type Result,
  type ReviewRunState,
  type WorkflowStatus,
} from '@agentic-sdlc-kit/contracts';
import { constitutionLessons } from '../../constitution/lessons.js';
import { resolveCommandTimeoutMs } from '../../verification/process-runner.js';
import { readJournal } from '../journal.js';
import { validateFeatureId } from '../tdd-run-store.js';
import { loadReviewRunState, reviewRunPath } from './review-run-store.js';

const DEFAULT_MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

export interface ReviewNextActionOptions {
  readonly projectRoot: string;
  readonly runId: string;
}

export async function journalRecordsPassedReview(
  projectRoot: string,
  runId: string,
): Promise<boolean> {
  const journalRes = await readJournal(projectRoot, runId);
  if (!journalRes.ok) return false;
  return journalRes.value.some(
    (e) => e.kind === 'review.finalized' && e.payload['status'] === 'passed',
  );
}

function buildAction(
  runId: string,
  status: WorkflowStatus,
  requiredAction: NextRequiredAction,
  nextInvocation: string,
  advisoryLessons: NextAction['advisoryLessons'] = [],
): NextAction {
  return {
    schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
    featureId: runId,
    status,
    requiredAction,
    verificationCommand: [],
    nextInvocation,
    blockingQuestions: [],
    advisoryLessons,
    constraints: {
      timeoutMs: resolveCommandTimeoutMs(),
      maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
    },
  };
}

function actionForStage(state: ReviewRunState): {
  status: WorkflowStatus;
  requiredAction: NextRequiredAction;
  nextInvocation: string;
} {
  const id = state.runId;
  switch (state.stage) {
    case 'collect':
      return { status: 'in_progress', requiredAction: 'review.collect', nextInvocation: `kit review ${id} collect` };
    case 'analyze':
      return { status: 'in_progress', requiredAction: 'review.analyze', nextInvocation: `kit review ${id} analyze` };
    case 'resolve':
      return { status: 'in_progress', requiredAction: 'review.resolve', nextInvocation: `kit review ${id} resolve` };
    case 'verify':
      return { status: 'in_progress', requiredAction: 'review.verify', nextInvocation: `kit review ${id} verify` };
    case 'completed':
      return { status: 'completed', requiredAction: 'run.completed', nextInvocation: `kit review ${id} status` };
  }
}

export async function computeReviewNextAction(
  opts: ReviewNextActionOptions,
): Promise<Result<NextAction>> {
  const idCheck = validateFeatureId(opts.runId);
  if (!idCheck.ok) return idCheck;
  const exists = await fs.access(reviewRunPath(opts.projectRoot, opts.runId)).then(
    () => true,
    () => false,
  );
  if (!exists) {
    return {
      ok: true,
      value: buildAction(opts.runId, 'pending', 'review.start', `kit review ${opts.runId} start`),
    };
  }
  const stateRes = await loadReviewRunState(opts.projectRoot, opts.runId);
  if (!stateRes.ok) return stateRes;
  const lessons =
    stateRes.value.files.length > 0
      ? await constitutionLessons(opts.projectRoot, stateRes.value.files)
      : { ok: true as const, value: [] };
  if (!lessons.ok) return lessons;
  const mapped = actionForStage(stateRes.value);
  return {
    ok: true,
    value: buildAction(opts.runId, mapped.status, mapped.requiredAction, mapped.nextInvocation, lessons.value),
  };
}
