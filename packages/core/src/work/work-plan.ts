// packages/core/src/work/work-plan.ts
//
// Universal work orchestration — plan construction.
//
// Builds a WorkPlan from a WorkIntent, WorkContext, and available
// capabilities. The plan is adaptive: tasks can be added, skipped,
// or re-planned as discoveries change the scope.

import type {
  WorkPlan,
  WorkTask,
  WorkIntent,
  WorkContext,
  PlanVerificationProfile,
  ApprovalRequirement,
  ExpectedArtifact,
} from '@agentic-sdlc-kit/contracts';

export interface PlanConstructionInput {
  readonly requestId: string;
  readonly intent: WorkIntent;
  readonly context: WorkContext;
  readonly tasks: readonly WorkTask[];
  readonly edges?: readonly { from: string; to: string; type: 'blocks' | 'enables' | 'related' }[];
  readonly verticalSlices?: readonly string[][];
  readonly verification?: PlanVerificationProfile;
  readonly approvalRequirements?: readonly ApprovalRequirement[];
  readonly expectedArtifacts?: readonly ExpectedArtifact[];
  readonly estimatedScope?: 'xs' | 's' | 'm' | 'l' | 'xl';
}

/**
 * Build a WorkPlan from intent, context, and tasks.
 */
export function buildWorkPlan(input: PlanConstructionInput): WorkPlan {
  const now = new Date().toISOString();

  return {
    schemaVersion: 1,
    requestId: input.requestId,
    tasks: [...input.tasks],
    edges: input.edges ? [...input.edges] : [],
    verticalSlices: input.verticalSlices ? [...input.verticalSlices] : [],
    verification: input.verification ?? {
      profile: 'evidence-citations',
      additionalChecks: [],
      gateMode: 'warn',
      mutationTesting: false,
    },
    approvalRequirements: input.approvalRequirements
      ? [...input.approvalRequirements]
      : [],
    expectedArtifacts: input.expectedArtifacts
      ? [...input.expectedArtifacts]
      : [],
    estimatedScope: input.estimatedScope ?? 'm',
    riskCeiling: input.intent.riskCeiling,
    createdAt: now,
    updatedAt: now,
  };
}
