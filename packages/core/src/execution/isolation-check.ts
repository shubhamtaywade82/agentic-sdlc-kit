// packages/core/src/execution/isolation-check.ts
//
// Decides whether a profile may run, given what the runtime probe found (roadmap Phase 8). Pure.
// A profile that requires isolation and has no reachable runtime is refused: never run on the host.

import type { ExecutionProfile } from '@agentic-sdlc-kit/contracts';

export interface RuntimeProbe {
  readonly reachable: boolean;
  readonly detail: string;
}

export type IsolationDecision =
  | { ok: true; mode: 'host' | 'container'; reason: string }
  | { ok: false; reason: string };

export function decideExecution(profile: ExecutionProfile, probe: RuntimeProbe | null): IsolationDecision {
  if (profile.kind === 'host') {
    return { ok: true, mode: 'host', reason: 'host execution (no isolation configured)' };
  }
  if (probe !== null && probe.reachable) {
    return { ok: true, mode: 'container', reason: `container runtime ${profile.container.runtime} is reachable` };
  }
  const why = probe === null ? 'the runtime has not been probed' : probe.detail;
  if (profile.requireIsolation) {
    return { ok: false, reason: `isolation is required but the ${profile.container.runtime} runtime is unavailable: ${why}. Refusing to run on the host.` };
  }
  // Advisory isolation: the caller may fall back, and must say so.
  return { ok: true, mode: 'host', reason: `isolation is advisory and the runtime is unavailable (${why}); running on the host` };
}
