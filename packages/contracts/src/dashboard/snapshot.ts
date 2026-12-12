// packages/contracts/src/dashboard/snapshot.ts
//
// Read-only dashboard snapshot (`kit dashboard snapshot --json`): the one
// document the sdlc-dashboard plugin renders. The plugin never derives SDLC
// state itself — every value here comes from a kit record, or is explicitly
// `unavailable` / `partial` with a reason. Absent telemetry is never filled
// with a demonstration value.

import { z } from 'zod';
import { NextRequiredActionSchema } from '../workflow/next-action.js';
import { WorkflowStatusSchema } from '../workflow/workflow.js';

export const DASHBOARD_SNAPSHOT_SCHEMA_VERSION = 1 as const;

/** `ok`: fully read. `partial`: some records read, some skipped (reason says which). `unavailable`: not read at all. */
export const SectionStatusSchema = z.enum(['ok', 'partial', 'unavailable']);
export type SectionStatus = z.infer<typeof SectionStatusSchema>;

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

export const TaskCountsSchema = z.object({
  /** Tasks in the validated plan; null when the plan could not be loaded. */
  total: z.number().int().nonnegative().nullable(),
  /** Tasks whose TDD phase is `completed`. */
  completed: z.number().int().nonnegative(),
  /** Incomplete tasks that have at least one recorded phase step. */
  running: z.number().int().nonnegative(),
  /** Plan tasks with no recorded state; null when total is unknown. */
  pending: z.number().int().nonnegative().nullable(),
});
export type TaskCounts = z.infer<typeof TaskCountsSchema>;

export const RunTasksSnapshotSchema = z.object({
  status: SectionStatusSchema,
  reason: z.string().optional(),
  counts: TaskCountsSchema.nullable(),
});

export type RunTasksSnapshot = z.infer<typeof RunTasksSnapshotSchema>;

export const RunJournalSnapshotSchema = z.object({
  status: SectionStatusSchema,
  reason: z.string().optional(),
  eventCount: z.number().int().nonnegative().nullable(),
  /** Chain verdict against the persisted tail anchor; null when the chain did not verify. */
  anchor: z.enum(['match', 'absent', 'truncated']).nullable(),
  lastEventKind: z.string().nullable(),
  lastEventAt: z.string().nullable(),
});
export type RunJournalSnapshot = z.infer<typeof RunJournalSnapshotSchema>;

export const RunSnapshotSchema = z.object({
  featureId: z.string().min(1),
  status: WorkflowStatusSchema,
  requiredAction: NextRequiredActionSchema,
  /** Target task of the next action; absent for run-level actions. */
  taskId: z.string().optional(),
  phase: z.enum(['red', 'green', 'refactor']).optional(),
  nextInvocation: z.string().min(1),
  blockingQuestions: z.array(z.string()),
  tasks: RunTasksSnapshotSchema,
  journal: RunJournalSnapshotSchema,
});
export type RunSnapshot = z.infer<typeof RunSnapshotSchema>;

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
});
export type DashboardSnapshot = z.infer<typeof DashboardSnapshotSchema>;
