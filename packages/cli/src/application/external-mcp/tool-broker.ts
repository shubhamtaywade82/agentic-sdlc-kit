// packages/cli/src/application/external-mcp/tool-broker.ts
//
// The one path by which the kit calls an external MCP tool (ADR-0029). Checks run in this
// order, and a refused call never contacts the server:
//   1. the registry is valid, the server is configured, and the arguments can be serialised;
//   2. under the ledger lock (shared across processes): the policy, with an approval that names
//      this server and tool, covers these exact arguments, has not expired, and has not been spent;
//   3. the arguments are an object within the server's size limit;
//   4. a `started` record is appended, which spends the approval, and only then is the server
//      contacted;
//   5. the tool is confirmed in the server's own list — a listing that is not the protocol's
//      shape ends as `listing_invalid` — its arguments fit its schema, and it is called with a
//      timeout;
//   6. the result is bounded — a malformed result ends as `result_malformed`, never as an
//      empty success — and an outcome record is appended.
// Every attempt writes at least one record. A record that cannot be written refuses the call.

import { createHash, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  ExternalMcpApprovalSchema,
  type AgentCapability,
  type ExternalExecutionReason,
  type ExternalExecutionStatus,
  type ExternalMcpApproval,
  type ExternalMcpServer,
} from '@agentic-sdlc-kit/contracts';
import type { Client } from '@modelcontextprotocol/client';
import { digestOf } from './canonical.js';
import { appendExecution, spentApprovalDigests } from './execution-recorder.js';
import { ConnectError, withConnectedClient } from './client-manager.js';
import { classifyFailure } from './failure-classifier.js';
import { LEDGER_WAIT_MS, LedgerLockedError, withLedgerLock } from './ledger-lock.js';
import { normalizeResult, type NormalizedResult } from './result-normalizer.js';
import { argumentsDoNotFit, ListingInvalidError, listOfferedTools } from './tool-discovery.js';
import { loadEffectiveServerConfig } from './effective-config.js';
import type { RegistryLocation } from './user-registry.js';
import { decideToolCall } from './tool-policy.js';

export interface ExternalCallRequest {
  readonly serverId: string;
  readonly tool: string;
  readonly args: unknown;
  readonly approval?: ExternalMcpApproval;
  readonly workflowId?: string;
}

export interface CallOptions {
  /** How long to wait for the ledger lock before refusing with `ledger_locked`. */
  readonly ledgerWaitMs?: number;
  /** The user registry location. Defaults to the user's configuration directory. */
  readonly registry?: RegistryLocation;
}

export interface ExternalCallResult {
  readonly executionId: string;
  readonly status: ExternalExecutionStatus;
  readonly reason?: ExternalExecutionReason;
  readonly value?: NormalizedResult;
  /**
   * False when a record could not be written. Status `denied`, reason `record_failed`: the call
   * did not run, and `intended` names the outcome the kit had decided on. Status `success` or
   * `failed` with recorded false: the call ran, and its outcome is not in the ledger. A caller
   * must surface that as a fault, not read it as "nothing happened".
   */
  readonly recorded: boolean;
  readonly intended?: {
    readonly status: ExternalExecutionStatus;
    readonly reason?: ExternalExecutionReason;
  };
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

/**
 * Recorded in place of an argument digest that could not be computed. The text starts with a NUL byte,
 * which canonical JSON never produces, so no serialisable argument can share this digest.
 */
const UNSERIALISABLE_HASH = createHash('sha256')
  .update('\u0000unserialisable-arguments', 'utf8')
  .digest('hex');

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
    const entry = { ...attempt, ts: new Date().toISOString(), ...fields };
    await appendExecution(projectRoot, entry as Parameters<typeof appendExecution>[1]);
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

/** Writes one refusal record. If that write fails, the call is still refused, and the intended outcome is kept. */
async function refuse(
  projectRoot: string,
  attempt: Attempt,
  status: ExternalExecutionStatus,
  reason: ExternalExecutionReason,
): Promise<ExternalCallResult> {
  if (await record(projectRoot, attempt, { status, reason })) {
    return { executionId: attempt.executionId, status, reason, recorded: true };
  }
  return {
    executionId: attempt.executionId,
    status: 'denied',
    reason: 'record_failed',
    recorded: false,
    intended: { status, reason },
  };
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
  if (!normalized.ok) return { status: 'failed', reason: normalized.reason };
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
    // A listing that is not the protocol's shape is the server's behaviour, not a kit fault,
    // so it is named as one rather than falling to internal_error.
    if (err instanceof ListingInvalidError) return { status: 'failed', reason: 'listing_invalid' };
    return classifyFailure(err);
  }
}

/** Policy, argument checks, and the `started` record. Runs while the ledger lock is held. */
async function admitLocked(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  base: Attempt,
): Promise<Admission> {
  let spent: Set<string>;
  try {
    spent = await spentApprovalDigests(projectRoot);
  } catch {
    return { admitted: false, result: await refuse(projectRoot, base, 'denied', 'record_failed') };
  }
  const supplied = request.approval !== undefined;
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
    // An approval was supplied but did not pass the schema: say so, rather than read as none given.
    const reason = supplied && approval === undefined ? 'approval_invalid' : verdict.gap;
    return {
      admitted: false,
      result: await refuse(projectRoot, granted, 'needs_approval', reason),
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
  options: CallOptions = {},
): Promise<ExternalCallResult> {
  const executionId = randomUUID();
  const loaded = await loadEffectiveServerConfig(projectRoot, options.registry);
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
  // A grant or an enabled flag does not depend on the ledger, so a refusal on either is decided
  // before the lock. Then a broken ledger cannot hide the real cause.
  const early = decideToolCall(server, request.tool, {
    inputHash,
    now: new Date(),
    spentApprovals: new Set(),
  });
  if (early.verdict === 'deny') {
    return refuse(
      projectRoot,
      { ...base, capabilityGranted: early.capability },
      'denied',
      early.reason,
    );
  }
  let admission: Admission;
  try {
    admission = await withLedgerLock(
      projectRoot,
      () => admitLocked(projectRoot, server, request, base),
      options.ledgerWaitMs ?? LEDGER_WAIT_MS,
    );
  } catch (err) {
    return refuse(
      projectRoot,
      base,
      'denied',
      err instanceof LedgerLockedError ? 'ledger_locked' : 'record_failed',
    );
  }
  return admission.admitted
    ? run(projectRoot, server, request, admission.attempt)
    : admission.result;
}
