// packages/contracts/src/work/work-plan.ts
//
// Universal work model — CT-13: work plan.
//
// `WorkPlan` is the computed plan for a work request: task graph,
// verification profile, approval requirements, and expected artifacts.
// It is adaptive — tasks can be added, skipped, or re-planned as
// discoveries change the scope.

import { z } from 'zod';
import { VerificationProfileSchema } from './vocabulary.js';
import { RiskBandSchema } from '../control-plane/schemas.js';

const SCHEMA_VERSION = 1 as const;

const timestamp = z.string().min(1);
const identifier = z.string().min(1);

/** A single task in the work plan. */
export const WorkTaskSchema = z.strictObject({
  id: identifier,
  /** Human-readable description of what this task does. */
  description: z.string().min(1),
  /** Work kind for this task. */
  kind: z.enum(['explore', 'explain', 'research', 'spike', 'poc', 'design', 'architecture-review', 'feature', 'extend', 'fix', 'debug', 'refactor', 'cleanup', 'optimize', 'upgrade', 'migrate', 'test-improve', 'document', 'review', 'ci-fix', 'release', 'incident', 'chore']),
  /** Observable outcomes that make this task complete. */
  acceptanceCriteria: z.array(z.string().min(1)).default([]),
  /** Dependencies — task IDs that must complete before this one. */
  dependencies: z.array(identifier).default([]),
  /** Likely files this task touches. */
  likelyFiles: z.array(z.string().min(1)).default([]),
  /** Estimated scope. */
  estimatedScope: z.enum(['xs', 's', 'm', 'l', 'xl']).default('m'),
  /** Risk level. */
  risk: z.enum(['low', 'medium', 'high']).default('low'),
  /** Verification command(s) for this task. */
  verification: z
    .object({
      command: z.array(z.string().min(1)).default([]),
      expectedStatus: z
        .enum(['passed', 'failed', 'skipped', 'blocked'])
        .default('passed'),
    })
    .default(() => ({ command: [] as string[], expectedStatus: 'passed' as const })),
  /** Whether this task requires human approval before starting. */
  requiresApproval: z.boolean().default(false),
  /** Current status. */
  status: z
    .enum(['pending', 'in-progress', 'completed', 'failed', 'skipped', 'blocked'])
    .default('pending'),
});
export type WorkTask = z.infer<typeof WorkTaskSchema>;

/** Verification profile for the whole plan. */
export const PlanVerificationProfileSchema = z.strictObject({
  /** Primary verification approach. */
  profile: VerificationProfileSchema,
  /** Additional verification checks beyond the primary profile. */
  additionalChecks: z.array(z.string().min(1)).default([]),
  /** Whether verification is enforced or advisory. */
  gateMode: z.enum(['warn', 'enforce']).default('warn'),
  /** Mutations testing stage, if applicable. */
  mutationTesting: z.boolean().default(false),
});
export type PlanVerificationProfile = z.infer<typeof PlanVerificationProfileSchema>;

/** An approval requirement — who must approve what and why. */
export const ApprovalRequirementSchema = z.strictObject({
  id: identifier,
  /** What needs approval. */
  target: z.string().min(1),
  /** Why approval is needed. */
  reason: z.string().min(1),
  /** Who can approve: human, agent, or both. */
  approver: z.enum(['human', 'agent', 'both']).default('human'),
  /** Autonomy ceiling that triggered this requirement. */
  autonomyCeiling: z.string().min(1),
  /** Whether this is already satisfied. */
  satisfied: z.boolean().default(false),
});
export type ApprovalRequirement = z.infer<typeof ApprovalRequirementSchema>;

/** An expected artifact — what the plan should produce. */
export const ExpectedArtifactSchema = z.strictObject({
  id: identifier,
  type: z.enum([
    'code-change',
    'test',
    'spec',
    'plan',
    'adr',
    'documentation',
    'review',
    'evidence',
    'lesson',
    'release',
  ]),
  /** Description of what the artifact contains. */
  description: z.string().min(1),
  /** Expected path, if known. */
  path: z.string().min(1).optional(),
  /** Whether this artifact is required for completion. */
  required: z.boolean().default(true),
});
export type ExpectedArtifact = z.infer<typeof ExpectedArtifactSchema>;

/** The work plan — computed from intent, context, and capabilities. */
export const WorkPlanSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** The request this plan belongs to. */
  requestId: identifier,
  /** Task graph — ordered by dependencies, but not necessarily sequential. */
  tasks: z.array(WorkTaskSchema).default([]),
  /** Dependency edges between tasks. */
  edges: z
    .array(
      z.object({
        from: identifier,
        to: identifier,
        type: z.enum(['blocks', 'enables', 'related']).default('blocks'),
      })
    )
    .default([]),
  /** Vertical slices — groups of tasks that can be delivered together. */
  verticalSlices: z.array(z.array(identifier)).default([]),
  /** Verification approach for this plan. */
  verification: PlanVerificationProfileSchema.default({
    profile: 'evidence-citations',
    additionalChecks: [],
    gateMode: 'warn',
    mutationTesting: false,
  }),
  /** Approval requirements — what needs approval before proceeding. */
  approvalRequirements: z.array(ApprovalRequirementSchema).default([]),
  /** Expected artifacts — what the plan should produce. */
  expectedArtifacts: z.array(ExpectedArtifactSchema).default([]),
  /** Estimated total effort. */
  estimatedScope: z.enum(['xs', 's', 'm', 'l', 'xl']).default('m'),
  /** Overall risk band. */
  riskCeiling: RiskBandSchema.default('R2'),
  /** When the plan was created. */
  createdAt: timestamp,
  /** When the plan was last updated. */
  updatedAt: timestamp,
});
export type WorkPlan = z.infer<typeof WorkPlanSchema>;

export const workPlanSchema = WorkPlanSchema;
