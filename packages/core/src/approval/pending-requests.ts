// Pending approval requests for opt-in native-question relay (ADR-0060 Mechanism C).

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { kitStateRoot } from '../workflows/state-root.js';

export interface InteractionQuestion {
  readonly id: string;
  readonly prompt: string;
  readonly why: string;
  readonly options: readonly string[];
  readonly required: boolean;
  /** More than one option can be picked. */
  readonly multiSelect?: boolean;
  /** The options are shortcuts: the user may also type their own answer. */
  readonly freeText?: boolean;
}

export interface PendingApprovalRequest {
  readonly requestId: string;
  readonly operation: string;
  readonly featureId?: string;
  readonly actionDigest: string;
  readonly summary: string;
  readonly requiredConfirmPhrase: string | null;
  readonly questions: readonly InteractionQuestion[];
  readonly createdAt: string;
  readonly expiresAt: string;
}

const DEFAULT_PENDING_TTL_MS = 300_000;
const REQUEST_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

function requestPath(projectRoot: string, requestId: string): string {
  return path.join(kitStateRoot(projectRoot), 'state', 'pending-approvals', `${requestId}.json`);
}

export async function createPendingApproval(
  projectRoot: string,
  input: Omit<PendingApprovalRequest, 'requestId' | 'createdAt' | 'expiresAt'> & {
    ttlMs?: number;
    now?: Date;
  },
): Promise<PendingApprovalRequest> {
  const now = input.now ?? new Date();
  const request: PendingApprovalRequest = {
    requestId: `req-${randomUUID().slice(0, 12)}`,
    operation: input.operation,
    ...(input.featureId ? { featureId: input.featureId } : {}),
    actionDigest: input.actionDigest,
    summary: input.summary,
    requiredConfirmPhrase: input.requiredConfirmPhrase,
    questions: input.questions,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + (input.ttlMs ?? DEFAULT_PENDING_TTL_MS)).toISOString(),
  };
  const file = requestPath(projectRoot, request.requestId);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(request, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });
  await fs.chmod(file, 0o600);
  return request;
}

export async function consumePendingApproval(
  projectRoot: string,
  input: { requestId: string; actionDigest: string; confirmPhrase?: string; now?: Date },
): Promise<{ ok: true; request: PendingApprovalRequest } | { ok: false; reason: string }> {
  if (!REQUEST_ID_RE.test(input.requestId)) return { ok: false, reason: 'invalid request id' };
  const file = requestPath(projectRoot, input.requestId);
  let request: PendingApprovalRequest;
  try {
    request = JSON.parse(await fs.readFile(file, 'utf8')) as PendingApprovalRequest;
  } catch {
    return { ok: false, reason: 'pending approval request not found' };
  }
  const now = input.now ?? new Date();
  if (new Date(request.expiresAt).getTime() <= now.getTime()) {
    await fs.unlink(file).catch(() => {});
    return { ok: false, reason: 'pending approval request expired' };
  }
  if (request.actionDigest !== input.actionDigest) {
    return { ok: false, reason: 'actionDigest mismatch' };
  }
  if (request.requiredConfirmPhrase !== null && input.confirmPhrase !== request.requiredConfirmPhrase) {
    return { ok: false, reason: `confirmation phrase must be '${request.requiredConfirmPhrase}'` };
  }
  await fs.unlink(file).catch(() => {});
  return { ok: true, request };
}
