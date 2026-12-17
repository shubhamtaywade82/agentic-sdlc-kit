// packages/cli/src/application/agent/orchestrator/open.ts
//
// Opens the orchestration for an invocation: a fresh run creates the worktree,
// a resumed run reuses it, and a resumed run whose worktree vanished recreates
// it from the current HEAD and records that honestly (in-worktree run state is
// lost with it, so phases restart).

import type { Result } from '@agentic-sdlc-kit/contracts';
import { createWorktreeWorkspace, workspaceExists } from '../workspace.js';
import { saveOrchestrationState } from './state-store.js';
import type { OrchestrationState } from './types.js';

export interface OpenInput {
  readonly projectRoot: string;
  readonly featureId: string;
  readonly providerId: string;
  readonly runId: string;
  readonly existing: OrchestrationState | undefined;
  readonly progress: (line: string) => void;
}

export async function openOrchestrationState(input: OpenInput): Promise<Result<OrchestrationState>> {
  if (!input.existing) return createState(input);
  return resumeState(input, input.existing);
}

async function createState(input: OpenInput): Promise<Result<OrchestrationState>> {
  const wsRes = await createWorktreeWorkspace(input.projectRoot, input.runId);
  if (!wsRes.ok) return wsRes;
  const now = new Date().toISOString();
  const state: OrchestrationState = {
    schemaVersion: 1,
    featureId: input.featureId,
    runId: input.runId,
    providerId: input.providerId,
    workspace: wsRes.value,
    status: 'running',
    startedAt: now,
    updatedAt: now,
    executions: [],
    notes: [],
  };
  await saveOrchestrationState(input.projectRoot, state);
  input.progress(
    `Mode 1 run ${input.runId} for ${input.featureId} — workspace ${wsRes.value.rootPath} (branch ${wsRes.value.branch})`,
  );
  return { ok: true, value: state };
}

async function resumeState(
  input: OpenInput,
  existing: OrchestrationState,
): Promise<Result<OrchestrationState>> {
  if (await workspaceExists(existing.workspace)) {
    input.progress(`Resuming run ${existing.runId} for ${input.featureId}`);
    return { ok: true, value: existing };
  }
  return recreateWorkspace(input, existing);
}

async function recreateWorkspace(
  input: OpenInput,
  existing: OrchestrationState,
): Promise<Result<OrchestrationState>> {
  const wsRes = await createWorktreeWorkspace(input.projectRoot, input.runId);
  if (!wsRes.ok) return wsRes;
  const now = new Date().toISOString();
  const state: OrchestrationState = {
    ...existing,
    workspace: wsRes.value,
    status: 'running',
    notes: [
      ...existing.notes,
      `workspace was missing on resume; recreated at ${wsRes.value.rootPath} (base ${wsRes.value.baseCommitSha}) — in-worktree run state restarted`,
    ],
    updatedAt: now,
  };
  await saveOrchestrationState(input.projectRoot, state);
  input.progress(`Workspace missing — recreated ${wsRes.value.rootPath} (run state restarts)`);
  return { ok: true, value: state };
}
