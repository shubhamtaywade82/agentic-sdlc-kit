// packages/contracts/src/work/work-projection.ts
//
// Universal work orchestration — single work-projection writer (D6-LIFECYCLE-01).

import { z } from 'zod';

const SCHEMA_VERSION = 1 as const;

export const WorkProjectionSchema = z.strictObject({
  /** Scope of the projection (workstream id or 'global'). */
  scope: z.string().min(1),
  /** Component that owns/writes this projection. */
  writer: z.string().min(1),
  /** Whether this writer is authoritative (not merely presentational). */
  authoritative: z.boolean(),
  /** Limitations. */
  limitations: z.array(z.string().min(1)).default([]),
});
export type WorkProjection = z.infer<typeof WorkProjectionSchema>;

export const SingleWriterAssertionSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Projections under assertion. */
  projections: z.array(WorkProjectionSchema).default([]),
  /** Violations (duplicate authoritative writers for the same scope). */
  violations: z.array(z.string().min(1)).default([]),
  /** Whether the assertion holds. */
  ok: z.boolean(),
});
export type SingleWriterAssertion = z.infer<typeof SingleWriterAssertionSchema>;

export const workProjectionSchema = WorkProjectionSchema;
export const singleWriterAssertionSchema = SingleWriterAssertionSchema;
