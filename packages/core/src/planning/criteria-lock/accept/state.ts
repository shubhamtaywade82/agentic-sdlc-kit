// packages/core/src/planning/criteria-lock/accept/state.ts
//
// Loads what an acceptance decides over: the plan, the lock on disk, the journal anchor and the drift.

import path from 'node:path';
import { Errors, type ImplementationPlan, type Result } from '@agentic-sdlc-kit/contracts';
import { loadPlan } from '../../parser.js';
import { criteriaDriftReport, driftBetween } from '../drift.js';
import { readCriteriaLock } from '../io.js';
import { lastJournaledLockHash } from '../journal-anchor.js';
import { nothingToAccept } from './refusals.js';
import type { AcceptState } from './types.js';
import { assertSafeIdSegment } from '../../../workflows/tdd-run-store.js';

/** The plan loaded for a feature must carry that feature's id; a mismatch means the wrong plan was loaded. */
export async function loadPlanFor(
  projectRoot: string,
  featureId: string,
): Promise<Result<ImplementationPlan>> {
  assertSafeIdSegment(featureId);
  const planDir = path.join(projectRoot, 'docs', 'plans', featureId);
  const planRes = await loadPlan(planDir);
  if (!planRes.ok) return planRes;
  const plan = planRes.value.plan;
  if (plan.featureId !== featureId) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Plan featureId '${plan.featureId}' does not match requested feature ` +
          `'${featureId}' (loaded from ${planDir}).`,
      ),
    };
  }
  return { ok: true, value: plan };
}

/** Loads plan, lock, anchor and drift, in that order. */
export async function loadAcceptState(
  projectRoot: string,
  featureId: string,
): Promise<Result<AcceptState>> {
  const planRes = await loadPlanFor(projectRoot, featureId);
  if (!planRes.ok) return planRes;
  const read = await readCriteriaLock(projectRoot, featureId);
  if (!read.ok) return read;
  const existing = read.value;
  if (existing === null) return nothingToAccept(featureId);
  const plan = planRes.value;
  const journaledHash = await lastJournaledLockHash(projectRoot, featureId);
  return {
    ok: true,
    value: {
      featureId,
      plan,
      existing,
      journaledHash,
      drift: driftBetween(existing, plan),
      report: criteriaDriftReport(existing, plan),
    },
  };
}
