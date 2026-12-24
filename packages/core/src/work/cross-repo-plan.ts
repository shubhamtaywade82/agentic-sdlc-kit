// packages/core/src/work/cross-repo-plan.ts
//
// Universal work orchestration — component workstreams and dependency edges (D5-PLN-01).

import type {
  CrossRepoPlan,
  PlanEdge,
  RevisionEvidence,
  Workstream,
  WorkstreamScope,
} from '@agentic-sdlc-kit/contracts';
import { crossRepoPlanSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface WorkstreamInput {
  readonly id: string;
  readonly componentId: string;
  readonly repositoryId: string;
  readonly objective: string;
  readonly paths?: readonly string[];
  readonly preconditions?: readonly string[];
  readonly revision: RevisionEvidence;
  readonly dependencies?: readonly string[];
  readonly limitations?: readonly string[];
}

export interface BuildPlanInput {
  readonly workstreams: readonly WorkstreamInput[];
  readonly edges?: readonly PlanEdge[];
  readonly limitations?: readonly string[];
}

function toWorkstream(input: WorkstreamInput): Workstream {
  const scope: WorkstreamScope = {
    repositoryId: input.repositoryId,
    paths: [...(input.paths ?? [])],
  };
  return {
    id: input.id,
    componentId: input.componentId,
    objective: input.objective,
    scope,
    preconditions: [...(input.preconditions ?? [])],
    revision: input.revision,
    dependencies: [...(input.dependencies ?? [])],
    limitations: [...(input.limitations ?? [])],
  };
}

/**
 * Build a cross-repo plan from workstream inputs and optional edges.
 * Replan (add a workstream) is supported by calling with an updated input set.
 */
export function buildCrossRepoPlan(input: BuildPlanInput): Result<CrossRepoPlan> {
  const ids = new Set<string>();
  for (const w of input.workstreams) {
    if (ids.has(w.id)) {
      return { ok: false, error: Errors.contractInvalid(`duplicate workstream id: ${w.id}`) };
    }
    ids.add(w.id);
  }
  // validate dependency references
  for (const w of input.workstreams) {
    for (const dep of w.dependencies ?? []) {
      if (!ids.has(dep)) {
        return { ok: false, error: Errors.contractInvalid(`workstream ${w.id} depends on unknown ${dep}`) };
      }
    }
  }

  const workstreams: Workstream[] = input.workstreams.map(toWorkstream);
  const edges: PlanEdge[] = [...(input.edges ?? [])];

  // auto-add depends-on edges from workstream.dependencies
  for (const w of workstreams) {
    for (const dep of w.dependencies) {
      if (!edges.some((e) => e.from === w.id && e.to === dep)) {
        edges.push({ from: w.id, to: dep, type: 'depends-on' });
      }
    }
  }

  const candidate: CrossRepoPlan = {
    schemaVersion: 1,
    workstreams,
    edges,
    limitations: [...(input.limitations ?? [])],
  };

  const parsed = crossRepoPlanSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`cross-repo plan invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}

/**
 * Replan by adding a new workstream (e.g., newly discovered consumer) to an existing plan.
 * Returns a new plan; does not mutate the input.
 */
export function replanOnNewConsumer(
  plan: CrossRepoPlan,
  newWorkstream: WorkstreamInput,
): Result<CrossRepoPlan> {
  if (plan.workstreams.some((w) => w.id === newWorkstream.id)) {
    return { ok: false, error: Errors.contractInvalid(`workstream already exists: ${newWorkstream.id}`) };
  }
  return buildCrossRepoPlan({
    workstreams: [...plan.workstreams.map((w) => ({
      id: w.id,
      componentId: w.componentId,
      repositoryId: w.scope.repositoryId,
      objective: w.objective,
      paths: w.scope.paths,
      preconditions: w.preconditions,
      revision: w.revision,
      dependencies: w.dependencies,
      limitations: w.limitations,
    })), newWorkstream],
    edges: plan.edges,
    limitations: plan.limitations,
  });
}
