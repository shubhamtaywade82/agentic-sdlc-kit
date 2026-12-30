// packages/core/src/workflows/next-action/compute.ts
// Entry point of the protocol answer. Gate order is fixed: review fallback, then the clarification
// hold, then feature.start, then the run-state branch.

import { promises as fs } from 'node:fs';
import type { NextAction, Result } from '@agentic-sdlc-kit/contracts';
import { NEXT_ACTION_SCHEMA_VERSION } from '@agentic-sdlc-kit/contracts';
import { clarificationHoldAction, clarificationStatus } from '../../elicitation/clarification.js';
import { computeReviewNextAction } from '../review/review-next-action.js';
import { reviewRunPath } from '../review/review-run-store.js';
import { featureRunPath, validateFeatureId } from '../tdd-run-store.js';
import { protocolConstraints, startAction } from './actions.js';
import { computeRunAction } from './run.js';
import type { NextActionOptions } from './types.js';

/**
 * Compute the next action for a feature run. `feature.start` is
 * returned (not an error) when no run state exists — it is a valid,
 * actionable protocol state, and the start command will surface any
 * spec/plan problems when it actually runs.
 */
export async function computeNextAction(opts: NextActionOptions): Promise<Result<NextAction>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;
  if (opts.mode === 'review') {
    return computeReviewNextAction({ projectRoot: opts.projectRoot, runId: opts.featureId });
  }

  // Distinguish "no run yet" (actionable: feature.start) from "run state
  // exists but will not load" (corruption: fail closed with the real error,
  // never a misleading feature.start that `start` itself would reject).
  const stateExists = await runStateExists(opts);
  if (!stateExists && opts.mode === undefined && (await hasReviewRun(opts))) {
    return computeReviewNextAction({ projectRoot: opts.projectRoot, runId: opts.featureId });
  }
  return computeFeatureAction(opts, stateExists);
}

async function runStateExists(opts: NextActionOptions): Promise<boolean> {
  try {
    await fs.access(featureRunPath(opts.projectRoot, opts.featureId));
    return true;
  } catch {
    return false;
  }
}

async function hasReviewRun(opts: NextActionOptions): Promise<boolean> {
  return fs.access(reviewRunPath(opts.projectRoot, opts.featureId)).then(
    () => true,
    () => false,
  );
}

async function computeFeatureAction(
  opts: NextActionOptions,
  stateExists: boolean,
): Promise<Result<NextAction>> {
  // Clarification gate: checked before feature.start and before any task action, so no
  // feature action is offered while a human decision is open. Fail closed on error.
  const clarification = await clarificationStatus(opts.projectRoot, opts.featureId);
  if (!clarification.ok) return clarification;
  if (clarification.value.blocked) {
    if (clarification.value.phase === 'awaiting-proposal') {
      return {
        ok: true,
        value: {
          schemaVersion: NEXT_ACTION_SCHEMA_VERSION,
          featureId: opts.featureId,
          status: 'blocked',
          requiredAction: 'agent.clarification-proposal',
          verificationCommand: [],
          nextInvocation: `kit elicit ${opts.featureId} --questions <file>`,
          nextTool: { name: 'kit_elicit', input: { featureId: opts.featureId } },
          blockingQuestions: [],
          advisoryLessons: [],
          constraints: protocolConstraints(),
        },
      };
    }
    return {
      ok: true,
      value: clarificationHoldAction(
        opts.featureId,
        clarification.value.missing,
        protocolConstraints(),
      ),
    };
  }
  if (!stateExists) return { ok: true, value: startAction(opts.featureId) };
  return computeRunAction(opts);
}
