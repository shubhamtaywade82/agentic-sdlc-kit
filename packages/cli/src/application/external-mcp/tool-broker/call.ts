import { randomUUID } from 'node:crypto';
import type { ExternalMcpServer } from '@agentic-sdlc-kit/contracts';
import { digestOf } from '../canonical.js';
import { loadEffectiveServerConfig } from '../effective-config.js';
import { LEDGER_WAIT_MS, LedgerLockedError, withLedgerLock } from '../ledger-lock.js';
import { decideToolCall } from '../tool-policy.js';
import { admitLocked } from './admit.js';
import { digestOrNull, refuse, UNSERIALISABLE_HASH } from './record.js';
import { run } from './run.js';
import type {
  Admission,
  Attempt,
  CallOptions,
  ExternalCallRequest,
  ExternalCallResult,
} from './types.js';

/** The attempt identity fixed before any check: server, tool, policy digest, and arguments digest. */
function baseAttempt(
  executionId: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  inputHash: string | null,
): Attempt {
  return {
    executionId,
    serverId: server.id,
    toolName: request.tool,
    workflowId: request.workflowId,
    policyHash: digestOf(server),
    inputHash: inputHash ?? UNSERIALISABLE_HASH,
  };
}

/** A grant or enabled-flag refusal, decided before the ledger is read, or undefined to proceed. */
async function refuseEarly(
  projectRoot: string,
  server: ExternalMcpServer,
  request: ExternalCallRequest,
  base: Attempt,
): Promise<ExternalCallResult | undefined> {
  // Decided before the lock, so a broken ledger cannot hide the real cause.
  const early = decideToolCall(server, request.tool, {
    inputHash: base.inputHash,
    now: new Date(),
    spentApprovals: new Set(),
  });
  if (early.verdict !== 'deny') return undefined;
  const attempt = { ...base, capabilityGranted: early.capability };
  return refuse(projectRoot, attempt, 'denied', early.reason);
}

/** Admission under the shared ledger lock. A lock timeout or a failed write refuses the call. */
async function admitUnderLock(
  projectRoot: string,
  base: Attempt,
  waitMs: number,
  admit: () => Promise<Admission>,
): Promise<Admission> {
  try {
    return await withLedgerLock(projectRoot, admit, waitMs);
  } catch (err) {
    const reason = err instanceof LedgerLockedError ? 'ledger_locked' : 'record_failed';
    return { admitted: false, result: await refuse(projectRoot, base, 'denied', reason) };
  }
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
  const base = baseAttempt(executionId, server, request, inputHash);
  if (inputHash === null) return refuse(projectRoot, base, 'denied', 'input_invalid');
  const early = await refuseEarly(projectRoot, server, request, base);
  if (early !== undefined) return early;
  const waitMs = options.ledgerWaitMs ?? LEDGER_WAIT_MS;
  const admission = await admitUnderLock(projectRoot, base, waitMs, () =>
    admitLocked(projectRoot, server, request, base),
  );
  return admission.admitted
    ? run(projectRoot, server, request, admission.attempt)
    : admission.result;
}
