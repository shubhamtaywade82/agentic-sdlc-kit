// packages/cli/src/application/code-intelligence/flow-provider/status.ts
//
// What the provider claims it can do, and whether its external tool reports it reachable.

import type { CodeIntelligenceToolCaller, ProviderCapabilities } from '@agentic-sdlc-kit/contracts';
import type { RfeHealth } from './payloads.js';

export function railsFlowCapabilities(): ProviderCapabilities {
  return {
    providerId: 'rails-flow-explorer',
    version: '0.1.0',
    languages: ['ruby', 'erb'],
    frameworks: ['rails'],
    supportsImpactAnalysis: true,
    supportsChangedFilesImpact: true,
    supportsRuntimeObservation: false,
  };
}

/** Reachability of rails-ai-context as RFE reports it, not merely that the server answers. */
export async function checkHealth(
  caller: CodeIntelligenceToolCaller,
): Promise<{ ok: boolean; details?: string }> {
  try {
    const res = await caller.call<RfeHealth>('rfe_health', {});
    if (res.provider.status === 'reachable')
      return { ok: true, details: res.provider.version ?? 'reachable' };
    return { ok: false, details: res.provider.error ?? res.status };
  } catch (err) {
    return { ok: false, details: err instanceof Error ? err.message : String(err) };
  }
}
