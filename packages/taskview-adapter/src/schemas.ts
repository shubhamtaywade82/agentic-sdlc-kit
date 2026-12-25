// packages/taskview-adapter/src/schemas.ts
//
// TaskView adapter contracts: the subset of TaskView's task payload, update
// patch, and webhook events the Kit relies on. Unknown response fields are
// stripped rather than rejected, so TaskView can add fields without breaking
// the adapter.

import { z } from 'zod';

export const TASKVIEW_WEBHOOK_SIGNATURE_HEADER = 'x-webhook-signature';

const TaskIdentifierSchema = z.number().int().positive();

export const TaskViewTaskSchema = z.object({
  id: TaskIdentifierSchema,
  goalId: TaskIdentifierSchema,
  description: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  complete: z.boolean().nullable().optional(),
  priorityId: z
    .union([z.literal(1), z.literal(2), z.literal(3)])
    .nullable()
    .optional(),
  statusId: z.number().int().nullable().optional(),
  goalListId: z.number().int().nullable().optional(),
  parentId: z.number().int().nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
  tags: z.array(z.number().int()).optional().default([]),
  assignedUsers: z.array(z.number().int()).optional().default([]),
  dateCreation: z.string().nullable().optional(),
  dateComplete: z.string().nullable().optional(),
  subtasks: z.array(z.unknown()).optional().default([]),
});
export type TaskViewTask = z.infer<typeof TaskViewTaskSchema>;

/** TaskView's PATCH response adds `syncFailed` when a completion sync failed. */
export const TaskViewUpdatedTaskSchema = TaskViewTaskSchema.extend({
  syncFailed: z.boolean().optional(),
});
export type TaskViewUpdatedTask = z.infer<typeof TaskViewUpdatedTaskSchema>;

export const TaskViewTaskPatchSchema = z.object({
  id: TaskIdentifierSchema,
  complete: z.boolean().optional(),
  note: z.string().optional(),
});
export type TaskViewTaskPatch = z.infer<typeof TaskViewTaskPatchSchema>;

export const TaskViewTaskEventSchema = z.object({
  event: z.enum(['task.created', 'task.updated']),
  timestamp: z.string().min(1),
  task: TaskViewTaskSchema,
  changes: z.record(z.string(), z.unknown()).optional(),
  initiatorId: z.number().int().nullable().optional(),
});
export type TaskViewTaskEvent = z.infer<typeof TaskViewTaskEventSchema>;

export const TaskViewDeletedEventSchema = z.object({
  event: z.literal('task.deleted'),
  timestamp: z.string().min(1),
  taskId: TaskIdentifierSchema,
  // TaskView emits 0 when the task could not be resolved before deletion.
  goalId: z.number().int().nonnegative(),
  initiatorId: z.number().int().nullable().optional(),
});
export type TaskViewDeletedEvent = z.infer<typeof TaskViewDeletedEventSchema>;

export const TaskViewTestEventSchema = z.object({
  event: z.literal('webhook.test'),
  timestamp: z.string().min(1),
  data: z.unknown().optional(),
});
export type TaskViewTestEvent = z.infer<typeof TaskViewTestEventSchema>;

export const TaskViewWebhookEventSchema = z.discriminatedUnion('event', [
  TaskViewTaskEventSchema,
  TaskViewDeletedEventSchema,
  TaskViewTestEventSchema,
]);
export type TaskViewWebhookEvent = z.infer<typeof TaskViewWebhookEventSchema>;
