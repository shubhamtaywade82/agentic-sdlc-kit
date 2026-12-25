// packages/taskview-adapter/src/index.ts
//
// TaskView project-management adapter: task/webhook schemas, WorkRequest and
// WorkOutcome mapping, signed-webhook verification, and a small task API
// client. Read-only against TaskView unless `client.updateTask` is called.

export {
  TASKVIEW_WEBHOOK_SIGNATURE_HEADER,
  TaskViewTaskSchema,
  TaskViewUpdatedTaskSchema,
  TaskViewTaskPatchSchema,
  TaskViewTaskEventSchema,
  TaskViewDeletedEventSchema,
  TaskViewTestEventSchema,
  TaskViewWebhookEventSchema,
  type TaskViewTask,
  type TaskViewUpdatedTask,
  type TaskViewTaskPatch,
  type TaskViewTaskEvent,
  type TaskViewDeletedEvent,
  type TaskViewTestEvent,
  type TaskViewWebhookEvent,
} from './schemas.js';

export {
  TASKVIEW_WORK_ITEM_PREFIX,
  taskViewWorkItemId,
  taskViewTaskToWorkRequest,
  outcomeNote,
  taskViewTaskToPatch,
  verdictNote,
  completionVerdictToTaskViewPatch,
  type TaskToWorkRequestOptions,
} from './mapping.js';

export {
  TaskViewApiError,
  createTaskViewClient,
  type TaskViewClient,
  type TaskViewClientOptions,
  type ListTasksInput,
} from './client.js';

export {
  signTaskViewWebhook,
  verifyTaskViewWebhookSignature,
  parseTaskViewWebhook,
  verifyAndParseTaskViewWebhook,
  type VerifyWebhookInput,
  type WebhookRejectReason,
  type WebhookResult,
} from './webhook.js';
