// packages/contracts/src/work/component-task.ts
//
// Universal work orchestration — bounded component tasks (D5-EXE-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const ComponentTaskKindSchema = z.enum(['read', 'write']);
export type ComponentTaskKind = z.infer<typeof ComponentTaskKindSchema>;

export const ComponentTaskStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'failed',
  'refused',
]);
export type ComponentTaskStatus = z.infer<typeof ComponentTaskStatusSchema>;

export const ComponentTaskSchema = z.strictObject({
  /** Task id. */
  id: z.string().min(1),
  /** Workstream id this task belongs to. */
  workstreamId: z.string().min(1),
  /** Component id. */
  componentId: z.string().min(1),
  /** Repository id. */
  repositoryId: z.string().min(1),
  /** Read or write. */
  kind: ComponentTaskKindSchema,
  /** Digest of preconditions (head SHA / tree fingerprint). */
  preconditionDigest: z.string().min(1),
  /** Attempt id. */
  attemptId: z.string().min(1),
  /** Component task ids this depends on. */
  dependencies: z.array(z.string().min(1)).default([]),
  /** Current status. */
  status: ComponentTaskStatusSchema.default('pending'),
  /** Correlated artifact references. */
  artifacts: z.array(z.string().min(1)).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ComponentTask = z.infer<typeof ComponentTaskSchema>;

export const ComponentTaskPlanSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Ordered tasks (dependencies first). */
  tasks: z.array(ComponentTaskSchema).default([]),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type ComponentTaskPlan = z.infer<typeof ComponentTaskPlanSchema>;

export const componentTaskSchema = ComponentTaskSchema;
export const componentTaskPlanSchema = ComponentTaskPlanSchema;
export const componentTaskKindSchema = ComponentTaskKindSchema;
export const componentTaskStatusSchema = ComponentTaskStatusSchema;
