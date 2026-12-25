// packages/cli/src/application/taskview/results.ts
//
// Reads the Kit result a TaskView link projects. Phase 3 projects recorded
// non-governed WorkOutcome files; governed runs project verified completion
// verdicts in Phase 4, so a governed outcome is refused here.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  GovernedRunKindSchema,
  WorkOutcomeSchema,
  type WorkOutcome,
} from '@agentic-sdlc-kit/contracts';
import { assertSafeIdSegment, escapeControls, kitStateRoot } from '@agentic-sdlc-kit/core';

export type WorkOutcomeRead =
  | { readonly ok: true; readonly outcome: WorkOutcome }
  | { readonly ok: false; readonly message: string };

export interface TaskViewCredentials {
  readonly baseUrl: string;
  readonly token: string;
}

function safeRequestId(requestId: string): string {
  return escapeControls(requestId).slice(0, 80);
}

function outcomeFailure(requestId: string, detail: string): WorkOutcomeRead {
  return { ok: false, message: `Kit WorkOutcome ${safeRequestId(requestId)} ${detail}` };
}

/** Read and validate `state/work-outcomes/<requestId>.json` from the Kit state root. */
export async function loadWorkOutcome(
  projectRoot: string,
  requestId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<WorkOutcomeRead> {
  try {
    assertSafeIdSegment(requestId, 'request id');
  } catch {
    return { ok: false, message: 'requestId must be a single path segment' };
  }
  const file = path.join(
    kitStateRoot(projectRoot, env),
    'state',
    'work-outcomes',
    `${requestId}.json`,
  );
  let raw: unknown;
  try {
    raw = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return outcomeFailure(requestId, 'was not found or is unreadable');
  }
  const parsed = WorkOutcomeSchema.safeParse(raw);
  if (!parsed.success) return outcomeFailure(requestId, 'is invalid');
  if (parsed.data.requestId !== requestId) {
    return outcomeFailure(requestId, 'has a mismatched requestId');
  }
  if (GovernedRunKindSchema.safeParse(parsed.data.kind).success) {
    return {
      ok: false,
      message:
        'Governed work requires a verified Kit completion verdict; WorkOutcome projection is non-governed only',
    };
  }
  return { ok: true, outcome: parsed.data };
}

export function taskViewCredentials(env: NodeJS.ProcessEnv): TaskViewCredentials | null {
  const baseUrl = env.TASKVIEW_URL?.trim();
  const token = env.TASKVIEW_TOKEN?.trim();
  if (!baseUrl || !token) return null;
  return { baseUrl, token };
}
