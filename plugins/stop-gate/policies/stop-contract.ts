// plugins/stop-gate/policies/stop-contract.ts
//
// Pure functions over the Stop-hook JSON contract (PORT-2). The hook
// itself runs `kit stop-gate --stop-hook` as a classic command hook; the
// host feeds the command's stdout to these rules. Pure and
// runtime-independent per ADR-0015 so they unit-test without a host.
//
// Contract (code.claude.com/docs/en/hooks, Stop):
//   - exit 0 + {"decision":"block","reason"} on stdout → the turn
//     continues and the model reads the reason;
//   - exit 0 + no decision output → the stop stands;
//   - a missing kit binary or any hook failure must mean "let it stop"
//     (fail open — a broken gate never holds the session hostage).

/** The Stop-hook decision the host should honor. */
export interface StopDecision {
  readonly block: boolean;
  /** The capped feedback for the model; empty when not blocking. */
  readonly reason: string;
}

export const LET_IT_STOP: StopDecision = { block: false, reason: '' };

/** Parse the kit's stdout into a Stop decision; anything unexpected lets it stop. */
export function parseStopHookOutput(stdout: string, exitCode: number | null): StopDecision {
  // Exit 0 is the only exit that can block; every other outcome (and
  // any unparseable output) lets the stop stand.
  if (exitCode !== 0) return LET_IT_STOP;
  const text = stdout.trim();
  if (text === '') return LET_IT_STOP;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Prose stdout is ignored on Stop per the contract; not JSON → no block.
    return LET_IT_STOP;
  }
  if (parsed === null || typeof parsed !== 'object' || !('decision' in parsed)) {
    return LET_IT_STOP;
  }
  const decision = (parsed as { decision?: unknown }).decision;
  if (decision !== 'block') return LET_IT_STOP;
  const reason = (parsed as { reason?: unknown }).reason;
  return {
    block: true,
    reason: typeof reason === 'string' ? reason : 'kit stop-gate: verification still failing',
  };
}

/** The argv the hook runs (kept here so tests and hooks.json agree). */
export const KIT_STOP_GATE_ARGV: readonly string[] = ['stop-gate', '--stop-hook'];
