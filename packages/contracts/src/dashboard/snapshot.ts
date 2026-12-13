// packages/contracts/src/dashboard/snapshot.ts
//
// Read-only dashboard snapshot (`kit dashboard snapshot --json`): the one
// document the sdlc-dashboard plugin renders. The plugin never derives SDLC
// state itself: every value comes from a kit record, or is explicitly
// `unavailable` / `partial` with a reason. Absent telemetry is never filled
// with a demonstration value.
//
// Schema v2 replaced v1 in place. The plugin is the only consumer and reads
// snapshots of exactly one version: a v1 document is refused with a reason,
// never rendered as if it carried the v2 sections.

import { z } from 'zod';
import { RunSnapshotSchema } from './run.js';
import { ReviewsSnapshotSchema } from './reviews.js';
import { SectionStatusSchema } from './sections.js';

export const DASHBOARD_SNAPSHOT_SCHEMA_VERSION = 2 as const;

export const RepositorySnapshotSchema = z.object({
  status: SectionStatusSchema,
  /** Absolute working-tree root; null when the directory is not a git work tree. */
  root: z.string().nullable(),
  /** Current branch name; null when detached or unknown. */
  branch: z.string().nullable(),
  /** Full HEAD commit SHA; null when the repository has no commits or is unknown. */
  headSha: z.string().nullable(),
  reason: z.string().optional(),
});
export type RepositorySnapshot = z.infer<typeof RepositorySnapshotSchema>;

export const DashboardSnapshotSchema = z.object({
  schemaVersion: z.literal(DASHBOARD_SNAPSHOT_SCHEMA_VERSION),
  /** ISO 8601 time the snapshot was read. */
  generatedAt: z.string().min(1),
  repository: RepositorySnapshotSchema,
  runs: z.object({
    status: SectionStatusSchema,
    reason: z.string().optional(),
    /** Feature runs, ordered by featureId for a stable render. */
    items: z.array(RunSnapshotSchema),
  }),
  reviews: ReviewsSnapshotSchema,
});
export type DashboardSnapshot = z.infer<typeof DashboardSnapshotSchema>;
