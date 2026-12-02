// packages/cli/src/application/external-mcp/tool-broker.ts
//
// The one path by which the kit calls an external MCP tool (ADR-0029). The checks run in
// this order, and a call that fails one of them is refused without contacting the server:
//   1. the registry is valid, the server is configured and enabled, and the tool is granted;
//   2. a state-changing capability needs an approval that names this server and this tool;
//   3. the arguments are an object within the server's size limit;
//   4. a `started` record is written; only after that write does the server get contacted;
//   5. the server's tool is confirmed, its arguments fit its schema, and it is called with a timeout;
//   6. the result is bounded, normalised, and an outcome record is written.
// Every attempt writes at least one record. A record that cannot be written refuses the call.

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
import { appendExecution } from './execution-recorder.js';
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
  /** False only when the record could not be written; the status then says why the call did not run. */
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
}

interface Outcome {
  readonly status: ExternalExecutionStatus;
  readonly reason?: ExternalExecutionReason;
  readonly value?: NormalizedResult;
  readonly outputHash?: string;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

async function record(
  projectRoot: string,
  attempt: Attempt,
  fields: Partial<Record<string, unknown>>,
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
  request: ExternalCallRequest & { args: Record<string, unknown> },
): Promise<Outcome> {
  const offered = await listOfferedTools(client);
  const tool = offered.find((t) => t.name === request.tool);
  if (tool === undefined) return { status: 'denied', reason: 'not_granted' };
  if (argumentsDoNotFit(tool, request.args)) return { status: 'denied', reason: 'input_invalid' };
  const result = await client.callTool(
    { name: request.tool, arguments: request.args },
    { timeout: server.timeoutMs },
  );
  const normalized = normalizeResult(result, server.maxOutputBytes);
  if (!normalized.ok) {
    const reason = normalized.reason === 'tool_error' ? 'tool_error' : 'output_too_large';
    return { status: 'failed', reason };
  }
  return { status: 'success', value: normalized.value, outputHash: normalized.outputHash };
}

async function invoke(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest & { args: Record<string, unknown> },
): Promise<Outcome> {
  try {
    return await withConnectedClient(server, projectRoot, (client) =>
      callWithin(client, server, request),
    );
  } catch (err) {
    if (err instanceof ConnectError) return { status: 'failed', reason: 'start_failed' };
    if (isTimeout(err)) return { status: 'timeout', reason: 'timeout' };
    return { status: 'failed', reason: 'tool_error' };
  }
}

async function run(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest & { args: Record<string, unknown> },
  attempt: Attempt,
): Promise<ExternalCallResult> {
  const started = await record(projectRoot, attempt, { status: 'started' });
  if (!started)
    return {
      executionId: attempt.executionId,
      status: 'denied',
      reason: 'record_failed',
      recorded: false,
    };
  const t0 = performance.now();
  const outcome = await invoke(projectRoot, server, request);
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

async function decideAndRun(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  base: Omit<Attempt, 'capabilityGranted'>,
): Promise<ExternalCallResult> {
  const verdict = decideToolCall(server, request.tool, approvalFor(request));
  if (verdict.verdict === 'deny') {
    return refuse(
      projectRoot,
      { ...base, capabilityGranted: verdict.capability },
      'denied',
      verdict.reason,
    );
  }
  const attempt: Attempt = { ...base, capabilityGranted: verdict.capability };
  if (verdict.verdict === 'needs_approval') {
    return refuse(projectRoot, attempt, 'needs_approval', 'approval_required');
  }
  if (!isPlainObject(request.args)) return refuse(projectRoot, attempt, 'denied', 'input_invalid');
  if (Buffer.byteLength(JSON.stringify(request.args), 'utf8') > server.maxInputBytes) {
    return refuse(projectRoot, attempt, 'denied', 'input_too_large');
  }
  return run(projectRoot, server, { ...request, args: request.args }, attempt);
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
  const base = {
    executionId,
    serverId: server.id,
    toolName: request.tool,
    workflowId: request.workflowId,
    policyHash: digestOf(server),
    inputHash: digestOf(request.args ?? null),
  };
  return decideAndRun(projectRoot, server, request, base);
}
