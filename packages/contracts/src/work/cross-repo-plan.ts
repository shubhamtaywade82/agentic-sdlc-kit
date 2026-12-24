// packages/contracts/src/work/cross-repo-plan.ts
//
// Universal work orchestration — component workstreams and dependency edges (D5-PLN-01).

import { z } from 'zod';
import { RevisionEvidenceSchema } from './repository-catalog.js';

const SCHEMA_VERSION = 1 as const;

export const WorkstreamScopeSchema = z.strictObject({
  /** Repository id this workstream belongs to. */
  repositoryId: z.string().min(1),
  /** Repository-relative paths in scope. */
  paths: z.array(z.string().min(1)).default([]),
});
export type WorkstreamScope = z.infer<typeof WorkstreamScopeSchema>;

export const WorkstreamSchema = z.strictObject({
  /** Unique workstream id. */
  id: z.string().min(1),
  /** Component id this workstream targets. */
  componentId: z.string().min(1),
  /** Per-component objective. */
  objective: z.string().min(1),
  /** Scope (repository + paths). */
  scope: WorkstreamScopeSchema,
  /** Preconditions that must hold before execution. */
  preconditions: z.array(z.string().min(1)).default([]),
  /** Revision evidence binding this workstream. */
  revision: RevisionEvidenceSchema,
  /** Workstream ids this depends on. */
  dependencies: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type Workstream = z.infer<typeof WorkstreamSchema>;

export const PlanEdgeSchema = z.strictObject({
  /** Source workstream id. */
  from: z.string().min(1),
  /** Target workstream id. */
  to: z.string().min(1),
  /** Edge type. */
  type: z.enum(['depends-on', 'blocks', 'informs']),
});
export type PlanEdge = z.infer<typeof PlanEdgeSchema>;

export const CrossRepoPlanSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Per-component workstreams. */
  workstreams: z.array(WorkstreamSchema).default([]),
  /** Dependency edges between workstreams. */
  edges: z.array(PlanEdgeSchema).default([]),
  /** Aggregate limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type CrossRepoPlan = z.infer<typeof CrossRepoPlanSchema>;

export const workstreamSchema = WorkstreamSchema;
export const planEdgeSchema = PlanEdgeSchema;
export const crossRepoPlanSchema = CrossRepoPlanSchema;
export const workstreamScopeSchema = WorkstreamScopeSchema;
