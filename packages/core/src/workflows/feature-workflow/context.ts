// packages/core/src/workflows/feature-workflow/context.ts
//
// Loads what a feature run is judged against (profile, spec, plan, execution order) and
// exposes the run-state read. Every load is fail-closed: a missing or mismatched artifact
// is a refusal, never a silent substitution.

import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  Errors,
  type FeatureSpecification,
  type ImplementationPlan,
  type ProjectProfile,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner } from '../../discovery/repository-scanner.js';
import { loadSpecification } from '../../specification/parser.js';
import { checkReuseDecisions } from '../../specification/validator.js';
import { loadPlan } from '../../planning/parser.js';
import { parseProfileFromYaml } from '../../project-profile/serializer.js';
import { appendJournalEvent, type JournalAppendInput } from '../journal.js';
import { assertSafeIdSegment, loadFeatureRunState, type FeatureRunState } from '../tdd-run-store.js';
import type { FeatureWorkflowOptions } from './types.js';

export interface FeatureContext {
  readonly profile: ProjectProfile;
  readonly spec: FeatureSpecification;
  readonly plan: ImplementationPlan;
  readonly executionOrder: readonly string[];
}

/**
 * Append a journal event WITHOUT blocking the workflow: the journal is
 * observability, never authority, and telemetry must not block the
 * evidence chain (the run-observer invariant). Events are awaited in
 * order so the chain sequence matches the executed sequence; only the
 * FAILURE is swallowed.
 */
export async function journal(projectRoot: string, input: JournalAppendInput): Promise<void> {
  const res = await appendJournalEvent(projectRoot, input);
  // Observability only: a journal failure is deliberately not propagated —
  // the phase evidence in the run state is the authority, and telemetry
  // must not block the evidence chain (the run-observer invariant). A
  // missing event is visible via `kit journal <featureId> --verify`.
  void res;
}

export async function loadProfile(root: string): Promise<Result<ProjectProfile>> {
  const p = path.join(root, '.ai-kit', 'project.yml');
  try {
    const yaml = await fs.readFile(p, 'utf8');
    return parseProfileFromYaml(yaml);
  } catch {
    return { ok: false, error: Errors.profileInvalid(`Missing project profile at ${p}`) };
  }
}

export async function loadFeatureContext(opts: FeatureWorkflowOptions): Promise<Result<FeatureContext>> {
  const scanner = new FileSystemRepositoryScanner();
  const scanRes = await scanner.scan(opts.projectRoot);
  if (!scanRes.ok) return scanRes;

  const profileRes = await loadProfile(opts.projectRoot);
  if (!profileRes.ok) return profileRes;

  const specRes = await loadSpecOf(opts, profileRes.value);
  if (!specRes.ok) return specRes;

  const planRes = await loadPlanOf(opts);
  if (!planRes.ok) return planRes;

  return {
    ok: true,
    value: {
      profile: profileRes.value,
      spec: specRes.value,
      plan: planRes.value.plan,
      executionOrder: planRes.value.executionOrder,
    },
  };
}

async function loadSpecOf(
  opts: FeatureWorkflowOptions,
  profile: ProjectProfile,
): Promise<Result<FeatureSpecification>> {
  assertSafeIdSegment(opts.featureId);
  const specDir = path.join(opts.projectRoot, 'docs', 'specifications', 'features', opts.featureId);
  const specRes = await loadSpecification(specDir);
  if (!specRes.ok) return specRes;
  if (profile.reuseDecisions?.required) {
    const reuseRes = checkReuseDecisions(specRes.value);
    if (!reuseRes.ok) return reuseRes;
  }
  // The spec's id must match the requested feature — a mismatch means the
  // directory contents belong to a different feature. Silent substitution
  // hides the problem (the 0.7.3 verification finding).
  if (specRes.value.id !== opts.featureId) {
    return {
      ok: false,
      error: Errors.specInvalid(
        `Specification id '${specRes.value.id}' does not match requested feature '${opts.featureId}' ` +
          `(loaded from ${specDir}).`,
      ),
    };
  }
  return specRes;
}

async function loadPlanOf(
  opts: FeatureWorkflowOptions,
): Promise<Result<{ plan: ImplementationPlan; executionOrder: readonly string[] }>> {
  const planDir = featurePlanDir(opts.projectRoot, opts.featureId);
  const planRes = await loadPlan(planDir);
  if (!planRes.ok) return planRes;

  const { plan, analysis } = planRes.value;
  if (plan.featureId !== opts.featureId) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Plan featureId '${plan.featureId}' does not match requested feature '${opts.featureId}' ` +
          `(loaded from ${planDir}).`,
      ),
    };
  }

  const dangling = analysis.executionOrder.filter((id) => !plan.tasks.some((t) => t.id === id));
  if (dangling.length > 0) {
    return {
      ok: false,
      error: Errors.planInvalid(`Execution order references unknown tasks: ${dangling.join(', ')}`),
    };
  }
  return { ok: true, value: { plan, executionOrder: analysis.executionOrder } };
}

export async function getFeatureRunState(
  projectRoot: string,
  featureId: string,
): Promise<Result<FeatureRunState>> {
  return loadFeatureRunState(projectRoot, featureId);
}

/** Directory of a feature's implementation plan. */
export function featurePlanDir(projectRoot: string, featureId: string): string {
  assertSafeIdSegment(featureId);
  return path.join(projectRoot, 'docs', 'plans', featureId);
}

/** Refusal for a task id the feature run state does not hold (shared by every phase driver). */
export function unknownTaskRefusal(featureId: string, taskId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(`Unknown task '${taskId}' in feature run ${featureId}`),
  };
}
