// packages/core/src/verification/isolated-execution.ts
//
// Roadmap Phase 8 (issue #49): turns an execution profile and a runtime
// decision into ONE plan for a verification run — host, container, or refusal.
// Pure: nothing here probes, spawns, or runs.
//
// Fail-closed rules this module owns:
//   - a decision that refuses (required isolation, unreachable runtime) is
//     propagated, never overridden;
//   - `network: allowlist` is NOT runnable today: containerRunArgv maps it to
//     a plain bridge network, which allows ALL outbound traffic — running that
//     while the profile promises allowedHosts would be a silently weaker
//     profile. Refused until a real enforcement driver exists (ADR-0034).

import type { ContainerIsolation, ExecutionProfile } from '@agentic-sdlc-kit/contracts';
import { containerRunArgv } from '../execution/container-argv.js';
import type { IsolationDecision } from '../execution/isolation-check.js';

/** What the runner needs to route commands for one verification run. */
export interface IsolationRequest {
  /** The parsed execution profile (.ai-kit/execution.yml). */
  readonly profile: ExecutionProfile;
  /** Absolute host workspace; it is the only directory mounted into the container. */
  readonly workspace: string;
  /** The caller's decision, from decideExecution after probing the runtime. */
  readonly decision: IsolationDecision;
}

export type ExecutionPlan =
  | { ok: true; kind: 'host'; note?: string }
  | { ok: true; kind: 'container'; isolation: ContainerIsolation; workspace: string }
  | { ok: false; reason: string };

export function planExecution(request: IsolationRequest | undefined): ExecutionPlan {
  if (request === undefined) return { ok: true, kind: 'host' };
  if (!request.decision.ok) return { ok: false, reason: request.decision.reason };
  if (request.decision.mode === 'host') {
    // Advisory fallback: allowed, and the report must say it happened.
    return { ok: true, kind: 'host', note: request.decision.reason };
  }
  // The mode is an OPEN set at runtime: a future contract value or a foreign
  // caller can arrive here, and the planner refuses what it does not
  // recognize rather than assume "not host means container" (fail-closed).
  // The closed union in IsolationDecision is the compile-time view only.
  const mode: string = request.decision.mode;
  if (mode !== 'container') {
    return {
      ok: false,
      reason:
        `internal: unknown isolation decision mode '${mode}' — ` +
        'refusing to run rather than guess where commands would execute',
    };
  }
  // A container-mode decision on a non-container profile is a caller bug:
  // refuse rather than read a field that is not there.
  if (request.profile.kind !== 'container') {
    return { ok: false, reason: 'internal: container decision on a non-container profile' };
  }
  const isolation = request.profile.container;
  if (isolation.network === 'allowlist') {
    return {
      ok: false,
      reason:
        `network allowlist is declared (${isolation.allowedHosts.join(', ') || 'no hosts'}) but the ` +
        'enforcement driver does not exist yet: the container would run with unrestricted bridge ' +
        'networking. Refusing rather than silently weakening the profile — use network: none until ' +
        'the allowlist driver lands (ADR-0034).',
    };
  }
  return { ok: true, kind: 'container', isolation, workspace: request.workspace };
}

/**
 * The container argv for one verification command, plus the profile's own
 * timeout cap. `sequence` + `now` keep container names unique per command
 * (`--name` is how the runtime identifies a run; a collision is a hard
 * container error).
 */
export function containerCommand(
  isolation: ContainerIsolation,
  workspace: string,
  command: readonly string[],
  sequence: number,
  now: number = Date.now(),
): { argv: string[]; profileTimeoutMs: number } {
  const name = `kit-verify-${sequence}-${now}`;
  const argv = containerRunArgv({ isolation, workspace, command, name });
  return { argv, profileTimeoutMs: isolation.timeoutSeconds * 1_000 };
}
