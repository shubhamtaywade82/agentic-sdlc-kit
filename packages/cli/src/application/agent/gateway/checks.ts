// packages/cli/src/application/agent/gateway/checks.ts
//
// Admission checks run before anything is persisted or dispatched: the frozen
// policy chain, the provider's capability grant, and budget enforceability.
// Each returns a Result; none throws.

import {
  computePolicyHash,
  Errors,
  type AgentExecutionRequest,
  type AgentPolicySnapshot,
  type AgentProviderCapabilities,
  type ExecutionBudget,
  type Result,
} from '@agentic-sdlc-kit/contracts';

/** The request's policy fields must be exactly the frozen snapshot's, and its hash must be the snapshot's hash. */
export function validatePolicyChain(
  request: AgentExecutionRequest,
  snapshot: AgentPolicySnapshot,
): Result<true> {
  if (!policyFieldsMatch(request, snapshot)) {
    return {
      ok: false,
      error: Errors.policyViolation(
        'Request policy fields diverge from the policy snapshot — ' +
          'the provider must receive exactly the frozen policy (fail closed)',
      ),
    };
  }
  const hash = computePolicyHash(snapshot);
  if (request.policyHash !== hash) {
    return {
      ok: false,
      error: Errors.policyViolation(
        `request.policyHash '${request.policyHash}' is not the hash of the supplied ` +
          `policy snapshot ('${hash}') — policy traceability is broken`,
      ),
    };
  }
  return { ok: true, value: true };
}

function policyFieldsMatch(request: AgentExecutionRequest, snapshot: AgentPolicySnapshot): boolean {
  const inline = {
    permissions: request.permissions,
    budget: request.budget,
    approvalPolicy: request.approvalPolicy,
  };
  const rendered = {
    permissions: snapshot.permissions,
    budget: snapshot.budget,
    approvalPolicy: snapshot.approvalPolicy,
  };
  return JSON.stringify(inline) === JSON.stringify(rendered);
}

/** Requested capabilities must be a subset of what the provider supports. */
export function checkCapabilityGrant(
  request: AgentExecutionRequest,
  caps: AgentProviderCapabilities,
): Result<true> {
  const missing = request.permissions.capabilities.filter((c) => !caps.capabilities.includes(c));
  if (missing.length > 0) {
    return {
      ok: false,
      error: Errors.policyViolation(
        `Provider '${request.providerId}' does not support the granted capabilities: ` +
          `${missing.join(', ')} (supports: ${caps.capabilities.join(', ') || 'none'}) — ` +
          `refusing to grant what cannot be exercised`,
      ),
    };
  }
  return { ok: true, value: true };
}

/**
 * Budget honesty (rev C): a limit the provider cannot enforce or report
 * must not be silently accepted. Monetary cost is the hard case — a
 * provider without reliable cost telemetry declares `best-effort`, and a
 * cost limit under `best-effort` is REJECTED: the evidence could never
 * honestly state the limit held. Token limits at `best-effort` are
 * accepted (the provider reports usage best-effort); duration and tool
 * calls are always gateway-enforced regardless of declaration, because
 * the gateway enforces them itself.
 */
export function checkBudgetEnforceability(
  budget: ExecutionBudget,
  caps: AgentProviderCapabilities,
  providerId: string,
): Result<true> {
  if (
    budget.maxEstimatedCost !== undefined &&
    caps.budgetEnforcement.maxEstimatedCost === 'best-effort'
  ) {
    return {
      ok: false,
      error: Errors.policyViolation(
        `Execution budget sets maxEstimatedCost but provider '${providerId}' declares ` +
          `cost enforcement 'best-effort' (no reliable cost telemetry) — the limit ` +
          `cannot be honestly enforced, so the execution is refused (fail closed)`,
      ),
    };
  }
  return { ok: true, value: true };
}
