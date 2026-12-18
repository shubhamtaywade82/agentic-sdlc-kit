// packages/contracts/src/dashboard/run.ts
//
// One feature run as the dashboard shows it. Every task state, check verdict
// and freshness flag is derived from kit records (plan, run state, checkpoint,
// journal). Where a record is missing or cannot be verified the field says so.

import { z } from 'zod';
import { NextRequiredActionSchema } from '../workflow/next-action.js';
import { WorkflowStatusSchema } from '../workflow/workflow.js';
import { JournalActorKindSchema, SectionStatusSchema } from './sections.js';

/** Events shown per run in the feed; the bound keeps a long journal from growing the snapshot. */
export const RUN_EVENT_WINDOW = 20 as const;

export const TddPhaseSchema = z.enum(['red', 'green', 'refactor', 'baseline']);

/**
 * `verified`: completed with fresh passing evidence. `running`: a TDD phase is
 * recorded and the task is not complete. `blocked`: waiting on an unmet
 * dependency, or completed without fresh evidence. `failed`: the latest
 * recorded check did not pass. `pending`: nothing recorded and no unmet
 * dependency. `unknown`: the plan is not loadable, so the state cannot be
 * decided without guessing.
 */
export const TaskStateSchema = z.enum(['pending', 'running', 'blocked', 'failed', 'verified', 'unknown']);
export type TaskState = z.infer<typeof TaskStateSchema>;

/**
 * `fresh`: the check's fingerprint equals the current content of the task's
 * planned files. `stale`: the content changed after the check. `unbound`: the
 * record predates SPEC T1.4 and carries no binding. `unavailable`: the current
 * fingerprint could not be computed.
 */
export const CheckFreshnessSchema = z.enum(['fresh', 'stale', 'unbound', 'unavailable']);
export type CheckFreshness = z.infer<typeof CheckFreshnessSchema>;

export const CheckExitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('zero') }),
  z.object({ kind: z.literal('nonzero'), classification: z.string().min(1) }),
]);

export const CheckSnapshotSchema = z.object({
  phase: TddPhaseSchema,
  status: z.enum(['passed', 'failed']),
  /**
   * Whether the phase accepted this step: red needs the targeted test to fail,
   * green and refactor need it to pass. A rejected step stays recorded, and the
   * phase does not advance past it.
   */
  gate: z.enum(['satisfied', 'rejected']),
  /** The check's verdict (SPEC §9.3), distinct from the phase status; null on records that predate it. */
  verdict: z.enum(['PASS', 'FAIL']).nullable(),
  /** The task's own verification command; null on records written before task-targeted verification. */
  command: z.array(z.string().min(1)).min(1).nullable(),
  /** `zero` when the command exited 0; `nonzero` with its failure classification otherwise; null when not recorded. */
  exit: CheckExitSchema.nullable(),
  reason: z.string().nullable(),
  timestamp: z.string().min(1),
  freshness: CheckFreshnessSchema,
  headSha: z.string().nullable(),
  diffFingerprint: z.string().nullable(),
  /** Pointer to the record the check's output is stored under (`<state file>#record=<n>`). */
  evidenceRef: z.string().nullable(),
});
export type CheckSnapshot = z.infer<typeof CheckSnapshotSchema>;

export const TaskSnapshotSchema = z.object({
  id: z.string().min(1),
  /** Null when the plan is not loadable: the description is unknown, not empty. */
  description: z.string().nullable(),
  /** Null when the plan is not loadable: the dependencies are unknown, not none. */
  dependencies: z.array(z.string()).nullable(),
  /** Dependencies that are not yet verified. Empty when none are unmet or the plan is unknown. */
  blockedBy: z.array(z.string()),
  state: TaskStateSchema,
  /** The TDD step the task is in: the next one the kit expects (the state advances past a passed gate). */
  phase: z.enum(['red', 'green', 'refactor', 'baseline', 'completed']).nullable(),
  /** Why the task is blocked, failed or unknown; null when the state needs no explanation. */
  reason: z.string().nullable(),
  /** True for the task the run's next action targets. */
  active: z.boolean(),
  checks: z.array(CheckSnapshotSchema),
});
export type TaskSnapshot = z.infer<typeof TaskSnapshotSchema>;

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
  /** Plan order when the plan loads; otherwise the tasks the run state records. */
  items: z.array(TaskSnapshotSchema),
});
export type RunTasksSnapshot = z.infer<typeof RunTasksSnapshotSchema>;

export const RunCheckpointSnapshotSchema = z.object({
  /** `ok` when the checkpoint verifies its digest; `unavailable` when missing or refused. */
  status: SectionStatusSchema,
  reason: z.string().optional(),
  savedAt: z.string().nullable(),
  /** Whether the checkpoint's digest equals the live state's; null when the checkpoint did not verify. */
  inSync: z.boolean().nullable(),
});
export type RunCheckpointSnapshot = z.infer<typeof RunCheckpointSnapshotSchema>;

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

/**
 * A journal event with its identity and nothing else: no payload, so no
 * evidence text, paths or output reach the dashboard. `seq` and `hash` name the
 * event exactly as the chain does.
 */
export const JournalEventItemSchema = z.object({
  seq: z.number().int().nonnegative(),
  ts: z.string().min(1),
  kind: z.string().min(1),
  actorKind: JournalActorKindSchema,
  taskId: z.string().nullable(),
  hash: z.string().min(1),
}).strict();
export type JournalEventItem = z.infer<typeof JournalEventItemSchema>;

export const RunEventsSnapshotSchema = z.object({
  status: SectionStatusSchema,
  reason: z.string().optional(),
  /** The most recent events, ordered by seq ascending, at most RUN_EVENT_WINDOW. */
  items: z.array(JournalEventItemSchema).max(RUN_EVENT_WINDOW),
});

export type RunEventsSnapshot = z.infer<typeof RunEventsSnapshotSchema>;

export const RunGovernanceSnapshotSchema = z.object({
  /** Always partial or unavailable: policy decisions and approvals are not persisted anywhere the kit reads. */
  status: SectionStatusSchema,
  reason: z.string().optional(),
  /** Governance journal events (criteria, tuning, lessons, memory), at most RUN_EVENT_WINDOW, ordered by seq. */
  items: z.array(JournalEventItemSchema).max(RUN_EVENT_WINDOW),
});
export type RunGovernanceSnapshot = z.infer<typeof RunGovernanceSnapshotSchema>;

export const RunSnapshotSchema = z.object({
  featureId: z.string().min(1),
  status: WorkflowStatusSchema,
  requiredAction: NextRequiredActionSchema,
  /** Target task of the next action; absent for run-level actions. */
  taskId: z.string().optional(),
  phase: TddPhaseSchema.optional(),
  nextInvocation: z.string().min(1),
  blockingQuestions: z.array(z.string()),
  tasks: RunTasksSnapshotSchema,
  checkpoint: RunCheckpointSnapshotSchema,
  journal: RunJournalSnapshotSchema,
  events: RunEventsSnapshotSchema,
  governance: RunGovernanceSnapshotSchema,
});
export type RunSnapshot = z.infer<typeof RunSnapshotSchema>;
