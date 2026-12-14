// packages/cli/src/application/agent/gateway/resume.ts
//
// Resume lookup: the persisted execution must exist, be readable, and name a
// provider that is still configured. The original request is never re-read
// for dispatch; the gateway's frozen record is the source of truth.

import { Errors, type AgentProvider, type Result } from '@agentic-sdlc-kit/contracts';
import { readExecution, type StoredAgentExecution } from '../execution-store.js';
import type { GatewayContext } from './context.js';

export interface Resumable {
  readonly existing: StoredAgentExecution;
  readonly provider: AgentProvider;
}

export async function loadResumable(
  ctx: GatewayContext,
  executionId: string,
): Promise<Result<Resumable>> {
  const loaded = await readExecution(ctx.projectRoot, executionId);
  if (loaded.status === 'corrupt') {
    return { ok: false, error: Errors.contractInvalid(loaded.error) };
  }
  if (loaded.status === 'missing') {
    return {
      ok: false,
      error: Errors.contractInvalid(`Unknown agent execution '${executionId}' — nothing to resume`),
    };
  }
  const existing = loaded.value;
  const provider = ctx.providers.get(existing.providerId);
  if (!provider) {
    return {
      ok: false,
      error: Errors.agentProviderNotConfigured(
        `Provider '${existing.providerId}' for execution ${executionId} is not configured`,
      ),
    };
  }
  return { ok: true, value: { existing, provider } };
}
