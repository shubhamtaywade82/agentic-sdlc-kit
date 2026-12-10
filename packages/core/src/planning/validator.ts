// packages/core/src/planning/validator.ts
//
// Validates ImplementationPlan schema, dependency references, DAG
// acyclicity, and (WF-02) verification-command targeting: a plan whose
// task commands cannot produce real, task-scoped evidence is refused or
// flagged here, before any Red/Green is recorded against it.

import {
  Errors,
  ImplementationPlanSchema,
  type ImplementationPlan,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { topologicalSort, type DagAnalysis } from './dag.js';
import { analyzeVerificationTargeting, type TargetingFinding } from './targeting.js';

export interface PlanValidationResult {
  readonly plan: ImplementationPlan;
  readonly analysis: DagAnalysis;
  /**
   * WF-02 targeting findings: 'error' findings failed validation (also
   * returned via the error message); 'warning' findings are advisory —
   * the plan validates, but the reviewer sees which task commands are
   * not tied to the task's likelyFiles.
   */
  readonly targetingWarnings: ReadonlyArray<TargetingFinding>;
}

function checkTaskReferences(plan: ImplementationPlan): string[] {
  const issues: string[] = [];
  const taskIds = new Set(plan.tasks.map((t) => t.id));

  if (taskIds.size !== plan.tasks.length) {
    issues.push('Plan contains duplicate task IDs');
  }

  for (const t of plan.tasks) {
    for (const dep of t.dependencies) {
      if (!taskIds.has(dep)) {
        issues.push(`Task ${t.id} references non-existent dependency '${dep}'`);
      }
    }
  }

  for (const edge of plan.edges) {
    if (!taskIds.has(edge.from)) {
      issues.push(`Edge references non-existent source task '${edge.from}'`);
    }
    if (!taskIds.has(edge.to)) {
      issues.push(`Edge references non-existent target task '${edge.to}'`);
    }
  }

  for (let i = 0; i < plan.verticalSlices.length; i++) {
    const slice = plan.verticalSlices[i]!;
    for (const taskId of slice) {
      if (!taskIds.has(taskId)) {
        issues.push(`Vertical slice ${i + 1} references non-existent task '${taskId}'`);
      }
    }
  }

  return issues;
}

export function validatePlan(candidate: unknown): Result<PlanValidationResult> {
  const parsed = ImplementationPlanSchema.safeParse(candidate);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    return { ok: false, error: Errors.planInvalid(`Schema validation failed: ${detail}`) };
  }

  const plan = parsed.data;
  const referenceIssues = checkTaskReferences(plan);
  if (referenceIssues.length > 0) {
    return { ok: false, error: Errors.planInvalid(referenceIssues.join('; ')) };
  }

  const dagResult = topologicalSort(plan.tasks, plan.edges);
  if (!dagResult.ok) {
    return dagResult;
  }

  // WF-02: refuse fabricated commands (no-ops, inline eval); surface
  // untargeted-but-real commands as warnings on the successful result.
  const targeting = analyzeVerificationTargeting(plan);
  const targetingErrors = targeting.filter((f) => f.severity === 'error');
  if (targetingErrors.length > 0) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Verification commands cannot produce real task-scoped evidence: ` +
          targetingErrors.map((f) => `${f.taskId}: ${f.message}`).join('; '),
      ),
    };
  }

  return {
    ok: true,
    value: {
      plan,
      analysis: dagResult.value,
      targetingWarnings: targeting.filter((f) => f.severity === 'warning'),
    },
  };
}
