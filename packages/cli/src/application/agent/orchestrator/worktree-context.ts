// packages/cli/src/application/agent/orchestrator/worktree-context.ts
//
// Spec and plan loaded from the WORKTREE — the same files the evidence gates
// verify against. Resolved once per invocation.

import path from 'node:path';
import type { ImplementationPlan, Result } from '@agentic-sdlc-kit/contracts';
import { assertSafeIdSegment, loadPlan, loadSpecification } from '@agentic-sdlc-kit/core';

export interface TaskDefinition {
  readonly description: string;
  readonly acceptanceCriteria: readonly string[];
  readonly likelyFiles: readonly string[];
  readonly verificationCommand: readonly string[];
}

export interface WorktreeContext {
  readonly specTitle: string;
  readonly specPath: string;
  readonly planPath: string;
  readonly executionOrder: readonly string[];
  readonly taskDefs: ReadonlyMap<string, TaskDefinition>;
}

function taskDefinitions(plan: ImplementationPlan): ReadonlyMap<string, TaskDefinition> {
  return new Map(
    plan.tasks.map((t) => [
      t.id,
      {
        description: t.description,
        acceptanceCriteria: t.acceptanceCriteria,
        likelyFiles: t.likelyFiles,
        verificationCommand: t.verification.command,
      },
    ]),
  );
}

export async function loadWorktreeContext(
  worktreeRoot: string,
  featureId: string,
): Promise<Result<WorktreeContext>> {
  assertSafeIdSegment(featureId);
  const specDir = path.join(worktreeRoot, 'docs', 'specifications', 'features', featureId);
  const specRes = await loadSpecification(specDir);
  if (!specRes.ok) return specRes;
  const spec = specRes.value;

  const planRes = await loadPlan(path.join(worktreeRoot, 'docs', 'plans', featureId));
  if (!planRes.ok) return planRes;
  const { plan, analysis } = planRes.value;

  return {
    ok: true,
    value: {
      specTitle: spec.title,
      specPath: path.relative(worktreeRoot, specDir),
      planPath: path.relative(worktreeRoot, path.join(worktreeRoot, 'docs', 'plans', featureId)),
      executionOrder: analysis.executionOrder,
      taskDefs: taskDefinitions(plan),
    },
  };
}
