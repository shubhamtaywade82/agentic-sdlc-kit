// packages/cli/src/application/taskview/state.ts
//
// Durable Kit-owned state for the TaskView bridge: links between TaskView
// tasks and Kit results, the signed-webhook inbox, and the projection outbox.
// Every mutation runs under one cross-process directory lock and atomically
// replaces the state file, so a crash leaves either the old or the new
// snapshot.

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { kitStateRoot, withDirectoryLock } from '@agentic-sdlc-kit/core';
import { TaskViewWebhookEventSchema } from '@agentic-sdlc-kit/taskview-adapter';

const BRIDGE_DIR = 'taskview-bridge';
const STATE_FILE = 'state.json';

export const BRIDGE_SCHEMA_VERSION = 1 as const;

export const InvalidationReasonSchema = z.enum([
  'task-deleted',
  'task-not-found',
  'project-mismatch',
]);
export type InvalidationReason = z.infer<typeof InvalidationReasonSchema>;

const SafeRequestIdSchema = z
  .string()
  .min(1)
  .regex(/^[^/\\\0]+$/)
  .refine((id) => id !== '.' && id !== '..', 'requestId must be a single path segment');

const LinkResultSchema = z.strictObject({
  kind: z.literal('work-outcome'),
  requestId: SafeRequestIdSchema,
});

const LinkProjectionSchema = z.strictObject({
  linkRevision: z.number().int().positive(),
  marker: z.string().min(1),
  complete: z.boolean(),
  appliedAt: z.string().min(1),
  patched: z.boolean(),
});

export const LinkSchema = z.strictObject({
  workItemId: z.string().min(1),
  goalId: z.number().int().positive(),
  taskId: z.number().int().positive(),
  result: LinkResultSchema,
  revision: z.number().int().positive(),
  status: z.enum(['active', 'invalidated']),
  invalidationReason: InvalidationReasonSchema.optional(),
  linkedAt: z.string().min(1),
  updatedAt: z.string().min(1),
  projection: LinkProjectionSchema.optional(),
});
export type BridgeLink = z.infer<typeof LinkSchema>;

export const InboxOutcomeSchema = z.enum([
  'ignored',
  'projection-enqueued',
  'link-invalidated',
]);
export type InboxOutcome = z.infer<typeof InboxOutcomeSchema>;

export const InboxEntrySchema = z.strictObject({
  key: z.string().min(1),
  event: TaskViewWebhookEventSchema,
  receivedAt: z.string().min(1),
  status: z.enum(['pending', 'processed']),
  processedAt: z.string().min(1).optional(),
  outcome: InboxOutcomeSchema.optional(),
});
export type InboxEntry = z.infer<typeof InboxEntrySchema>;

export const OutboxJobStatusSchema = z.enum([
  'pending',
  'in-flight',
  'succeeded',
  'dead-letter',
  'cancelled',
  'superseded',
]);
export type OutboxJobStatus = z.infer<typeof OutboxJobStatusSchema>;

const JobLeaseSchema = z.strictObject({
  token: z.string().min(1),
  expiresAt: z.string().min(1),
});

const JobResultSchema = z.strictObject({
  marker: z.string().min(1),
  complete: z.boolean(),
  patched: z.boolean(),
});

export const OutboxJobSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.literal('project'),
  workItemId: z.string().min(1),
  goalId: z.number().int().positive(),
  taskId: z.number().int().positive(),
  linkRevision: z.number().int().positive(),
  status: OutboxJobStatusSchema,
  attempts: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  nextAttemptAt: z.string().min(1),
  lease: JobLeaseSchema.optional(),
  lastError: z.string().min(1).optional(),
  forcePatch: z.boolean().optional(),
  result: JobResultSchema.optional(),
});
export type OutboxJob = z.infer<typeof OutboxJobSchema>;

export const BridgeStateSchema = z.strictObject({
  schemaVersion: z.literal(BRIDGE_SCHEMA_VERSION),
  links: z.record(z.string(), LinkSchema),
  inbox: z.record(z.string(), InboxEntrySchema),
  outbox: z.record(z.string(), OutboxJobSchema),
});
export type BridgeState = z.infer<typeof BridgeStateSchema>;

export class BridgeStateError extends Error {
  constructor() {
    super('TaskView bridge state is unreadable; left unchanged');
    this.name = 'BridgeStateError';
  }
}

export function emptyBridgeState(): BridgeState {
  return { schemaVersion: BRIDGE_SCHEMA_VERSION, links: {}, inbox: {}, outbox: {} };
}

export function bridgeDir(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', BRIDGE_DIR);
}

export function bridgeStatePath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(bridgeDir(projectRoot, env), STATE_FILE);
}

function bridgeLockPath(projectRoot: string, env: NodeJS.ProcessEnv): string {
  return path.join(bridgeDir(projectRoot, env), 'state.lock');
}

/** Per-task lock serialises bridge projection work across processes for the same TaskView task. */
export function taskProjectionLockPath(
  projectRoot: string,
  workItemId: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const digest = createHash('sha256').update(workItemId, 'utf8').digest('hex').slice(0, 24);
  return path.join(bridgeDir(projectRoot, env), 'locks', `task-${digest}.lock`);
}

/** Read a consistent snapshot. Missing state is the empty bridge; corrupt state fails closed. */
export async function loadBridgeState(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<BridgeState> {
  let text: string;
  try {
    text = await fs.readFile(bridgeStatePath(projectRoot, env), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyBridgeState();
    throw new BridgeStateError();
  }
  try {
    return BridgeStateSchema.parse(JSON.parse(text));
  } catch {
    throw new BridgeStateError();
  }
}

async function writeBridgeState(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
  state: BridgeState,
): Promise<void> {
  const target = bridgeStatePath(projectRoot, env);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await fs.rename(tmp, target);
  } catch (error) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Run one atomic read-modify-write of bridge state while holding the cross-process lock. */
export async function updateBridgeState<T>(
  projectRoot: string,
  env: NodeJS.ProcessEnv,
  mutate: (state: BridgeState) => T,
): Promise<T> {
  return withDirectoryLock(bridgeLockPath(projectRoot, env), async () => {
    const state = await loadBridgeState(projectRoot, env);
    const result = mutate(state);
    const valid = BridgeStateSchema.parse(state);
    await writeBridgeState(projectRoot, env, valid);
    return result;
  });
}
