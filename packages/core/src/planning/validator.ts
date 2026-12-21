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
  type StoryKindGateFinding,
} from '@agentic-sdlc-kit/contracts';
import { topologicalSort, type DagAnalysis } from './dag.js';
import { findOwnershipConflicts } from './ownership.js';
import { analyzeVerificationTargeting, type TargetingFinding } from './targeting.js';
import { evaluateStoryKindGates } from './story-kind-gates.js';
import { findLikelyFileOverlaps, type LikelyFileOverlap } from './likely-file-overlap.js';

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
  /**
   * PORT-9 (ADR-0041): the story-kind gate findings. Non-empty fails
   * validation (a plan missing its kind's evidence is not a plan yet);
   * the summary lines surface in the success output.
   */
  readonly storyKindFindings: ReadonlyArray<StoryKindGateFinding>;
  readonly storyKindSummary: ReadonlyArray<string>;
  /**
   * #402: earlier-later task pairs that share a likely file. Advisory, like the
   * targeting warnings: completing the later task changes a file the earlier
   * task's final check covers, so the earlier task's evidence can go stale.
   */
  readonly overlapWarnings: ReadonlyArray<LikelyFileOverlap>;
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

  // G-PLAN: file/component ownership disjoint. Independent tasks owning
  // the same path are the concurrent conflict POL-12 denies; dependent
  // sharing is serialized and stays legal.
  const conflicts = findOwnershipConflicts(plan);
  if (conflicts.length > 0) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Ownership conflict (POL-12): independent tasks own the same path — ` +
          `${conflicts.map((c) => `${c.path} (${c.owners.join(' & ')})`).join('; ')}. ` +
          `Add a dependency edge to serialize them or split the ownership.`,
      ),
    };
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

  // PORT-9 (ADR-0041): the story-kind gate set — footprints, caps and
  // the kind's evidence, checked here so an unevidenced kind cannot
  // start a run. Findings refuse validation; the summary reports the
  // frozen numbers on success.
  const kindGates = evaluateStoryKindGates(plan);
  if (kindGates.findings.length > 0) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Story-kind gates failed (${kindGates.kind}): ` +
          kindGates.findings.map((f) => f.message).join('; '),
      ),
    };
  }

  return {
    ok: true,
    value: {
      plan,
      analysis: dagResult.value,
      targetingWarnings: targeting.filter((f) => f.severity === 'warning'),
      storyKindFindings: kindGates.findings,
      storyKindSummary: kindGates.summary,
      overlapWarnings: findLikelyFileOverlaps(plan.tasks, dagResult.value.executionOrder),
    },
  };
}
