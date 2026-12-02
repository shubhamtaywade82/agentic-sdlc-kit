// packages/cli/src/application/external-mcp/tool-broker.ts
//
// The one path by which the kit calls an external MCP tool (ADR-0029). Checks run in this
// order, and a refused call never contacts the server:
//   1. the registry is valid, the server is configured, and the arguments can be serialised;
//   2. the policy: the server is enabled, the tool is granted, and a state-changing capability
//      has an approval that names this server and tool, covers these exact arguments, has
//      not expired, and has not been spent in the log;
//   3. the arguments are an object within the server's size limit;
//   4. a `started` record is appended, and only then is the server contacted;
//   5. the tool is confirmed in the server's own list, its arguments fit its schema, and it is
//      called with a timeout;
//   6. the result is bounded, and an outcome record is appended.
// Every attempt writes at least one record. A record that cannot be written refuses the call.
//
// Steps 2 and 4 run under a per-project lock, so two calls in one process cannot both spend
// the same approval. The lock does not cover other processes.

import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  ExternalMcpApprovalSchema,
  type AgentCapability,
  type ExternalExecutionReason,
  type ExternalExecutionStatus,
  type ExternalMcpApproval,
  type ExternalMcpServer,
} from '@agentic-sdlc-kit/contracts';
import { SdkError, SdkErrorCode, type Client } from '@modelcontextprotocol/client';
import { digestOf } from './canonical.js';
import { appendExecution, spentApprovalDigests } from './execution-recorder.js';
import { ConnectError, withConnectedClient } from './client-manager.js';
import { normalizeResult, type NormalizedResult } from './result-normalizer.js';
import { argumentsDoNotFit, listOfferedTools } from './tool-discovery.js';
import { loadServerConfig } from './server-config.js';
import { decideToolCall } from './tool-policy.js';

export interface ExternalCallRequest {
  readonly serverId: string;
  readonly tool: string;
  readonly args: unknown;
  readonly approval?: ExternalMcpApproval;
  readonly workflowId?: string;
}

export interface ExternalCallResult {
  readonly executionId: string;
  readonly status: ExternalExecutionStatus;
  readonly reason?: ExternalExecutionReason;
  readonly value?: NormalizedResult;
  /**
   * False when a record could not be written. Status `denied`, reason `record_failed`: the call
   * did not run. Status `success` or `failed` with recorded false: the call ran, and its outcome
   * is not in the ledger. A caller must treat the second case as a fault to surface, not as "nothing happened".
   */
  readonly recorded: boolean;
}

interface Attempt {
  readonly executionId: string;
  readonly serverId: string;
  readonly toolName: string;
  readonly workflowId?: string;
  readonly capabilityGranted?: AgentCapability;
  readonly policyHash: string;
  readonly inputHash: string;
  readonly approvalDigest?: string;
}

interface Outcome {
  readonly status: ExternalExecutionStatus;
  readonly reason?: ExternalExecutionReason;
  readonly value?: NormalizedResult;
  readonly outputHash?: string;
}

type Admission =
  { admitted: true; attempt: Attempt } | { admitted: false; result: ExternalCallResult };

/** Recorded in place of an argument digest that could not be computed. */
const UNSERIALISABLE_HASH = digestOf('unserialisable-arguments');

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** The digest of the arguments, or null when they cannot be serialised (a cycle, a BigInt). */
function digestOrNull(args: unknown): string | null {
  try {
    return digestOf(args ?? null);
  } catch {
    return null;
  }
}

async function record(
  projectRoot: string,
  attempt: Attempt,
  fields: Record<string, unknown>,
): Promise<boolean> {
  try {
    await appendExecution(projectRoot, {
      ...attempt,
      ts: new Date().toISOString(),
      ...fields,
    } as Parameters<typeof appendExecution>[1]);
    return true;
  } catch {
    return false;
  }
}

function approvalFor(request: ExternalCallRequest): ExternalMcpApproval | undefined {
  if (request.approval === undefined) return undefined;
  const parsed = ExternalMcpApprovalSchema.safeParse(request.approval);
  return parsed.success ? parsed.data : undefined;
}

async function refuse(
  projectRoot: string,
  attempt: Attempt,
  status: ExternalExecutionStatus,
  reason: ExternalExecutionReason,
): Promise<ExternalCallResult> {
  const recorded = await record(projectRoot, attempt, { status, reason });
  if (!recorded)
    return {
      executionId: attempt.executionId,
      status: 'denied',
      reason: 'record_failed',
      recorded,
    };
  return { executionId: attempt.executionId, status, reason, recorded };
}

function isTimeout(err: unknown): boolean {
  return err instanceof SdkError && err.code === SdkErrorCode.RequestTimeout;
}

async function callWithin(
  client: Client,
  server: ExternalMcpServer,
  tool: string,
  args: Record<string, unknown>,
): Promise<Outcome> {
  const offered = await listOfferedTools(client, server.timeoutMs);
  const found = offered.find((t) => t.name === tool);
  if (found === undefined) return { status: 'failed', reason: 'tool_unavailable' };
  if (argumentsDoNotFit(found, args)) return { status: 'denied', reason: 'input_invalid' };
  const result = await client.callTool(
    { name: tool, arguments: args },
    { timeout: server.timeoutMs },
  );
  const normalized = normalizeResult(result, server.maxOutputBytes);
  if (!normalized.ok) {
    return {
      status: 'failed',
      reason: normalized.reason === 'tool_error' ? 'tool_error' : 'output_too_large',
    };
  }
  return { status: 'success', value: normalized.value, outputHash: normalized.outputHash };
}

async function invoke(
  projectRoot: string,
  server: ExternalMcpServer,
  tool: string,
  args: Record<string, unknown>,
): Promise<Outcome> {
  try {
    return await withConnectedClient(server, projectRoot, (client) =>
      callWithin(client, server, tool, args),
    );
  } catch (err) {
    if (err instanceof ConnectError) return { status: 'failed', reason: 'start_failed' };
    if (isTimeout(err)) return { status: 'timeout', reason: 'timeout' };
    return { status: 'failed', reason: 'tool_error' };
  }
}

/** Serialises admissions per project, so two calls in this process cannot spend one approval twice. */
const locks = new Map<string, Promise<void>>();

async function exclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => (release = resolve));
  locks.set(
    key,
    previous.then(() => current),
  );
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

/** The spend ledger cannot be read, so approvals cannot be checked. The call is refused rather than run unchecked. */
async function ledgerUnreadable(projectRoot: string, base: Attempt): Promise<Admission> {
  return { admitted: false, result: await refuse(projectRoot, base, 'denied', 'record_failed') };
}

/** Policy, argument checks, and the `started` record. Runs under the project lock. */
async function admit(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  base: Attempt,
): Promise<Admission> {
  let spent: Set<string>;
  try {
    spent = await spentApprovalDigests(projectRoot);
  } catch {
    return ledgerUnreadable(projectRoot, base);
  }
  const approval = approvalFor(request);
  const verdict = decideToolCall(server, request.tool, {
    inputHash: base.inputHash,
    approval,
    now: new Date(),
    spentApprovals: spent,
  });
  if (verdict.verdict === 'deny') {
    const attempt = { ...base, capabilityGranted: verdict.capability };
    return {
      admitted: false,
      result: await refuse(projectRoot, attempt, 'denied', verdict.reason),
    };
  }
  const granted = { ...base, capabilityGranted: verdict.capability };
  if (verdict.verdict === 'needs_approval') {
    return {
      admitted: false,
      result: await refuse(projectRoot, granted, 'needs_approval', verdict.gap),
    };
  }
  if (!isPlainObject(request.args)) {
    return {
      admitted: false,
      result: await refuse(projectRoot, granted, 'denied', 'input_invalid'),
    };
  }
  if (Buffer.byteLength(JSON.stringify(request.args), 'utf8') > server.maxInputBytes) {
    return {
      admitted: false,
      result: await refuse(projectRoot, granted, 'denied', 'input_too_large'),
    };
  }
  const attempt: Attempt = { ...granted, approvalDigest: verdict.approvalDigest };
  if (!(await record(projectRoot, attempt, { status: 'started' }))) {
    return {
      admitted: false,
      result: {
        executionId: attempt.executionId,
        status: 'denied',
        reason: 'record_failed',
        recorded: false,
      },
    };
  }
  return { admitted: true, attempt };
}

async function run(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  attempt: Attempt,
): Promise<ExternalCallResult> {
  const args = request.args as Record<string, unknown>;
  const t0 = performance.now();
  const outcome = await invoke(projectRoot, server, request.tool, args);
  const durationMs = Math.round(performance.now() - t0);
  const recorded = await record(projectRoot, attempt, {
    status: outcome.status,
    reason: outcome.reason,
    outputHash: outcome.outputHash,
    durationMs,
  });
  return {
    executionId: attempt.executionId,
    status: outcome.status,
    reason: outcome.reason,
    value: outcome.value,
    recorded,
  };
}

/** Calls one granted tool on one configured server, or refuses it. Never throws for a refused or failed call. */
export async function callExternalTool(
  projectRoot: string,
  request: ExternalCallRequest,
): Promise<ExternalCallResult> {
  const executionId = randomUUID();
  const loaded = await loadServerConfig(projectRoot);
  if (!loaded.ok)
    return { executionId, status: 'denied', reason: 'config_invalid', recorded: false };
  const server = loaded.config.servers.find((s) => s.id === request.serverId);
  if (server === undefined)
    return { executionId, status: 'denied', reason: 'unknown_server', recorded: false };
  const inputHash = digestOrNull(request.args);
  const base: Attempt = {
    executionId,
    serverId: server.id,
    toolName: request.tool,
    workflowId: request.workflowId,
    policyHash: digestOf(server),
    inputHash: inputHash ?? UNSERIALISABLE_HASH,
  };
  if (inputHash === null) return refuse(projectRoot, base, 'denied', 'input_invalid');
  const admission = await exclusive(projectRoot, () => admit(projectRoot, server, request, base));
  return admission.admitted
    ? run(projectRoot, server, request, admission.attempt)
    : admission.result;
}
