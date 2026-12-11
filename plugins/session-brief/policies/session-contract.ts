// plugins/session-brief/policies/session-contract.ts
//
// Pure functions over the SessionStart-hook contract (PORT-12). The
// hook runs `kit context --session` as a classic command hook; the
// host feeds the command's stdout into the session's opening context.
// Pure and runtime-independent per ADR-0015 so they unit-test without
// a host.
//
// Contract (code.claude.com/docs/en/hooks, SessionStart):
//   - exit 0 + plain stdout → the text becomes context for the model;
//   - a missing kit binary or any failure means "no brief": the session
//     starts anyway, unbriefed (fail open — the hook must never block
//     a session start);
//   - the kit's rendered brief is already capped in core; the hook-side
//     cap is a second, independent bound.

/**
 * Decide what the host should inject. Only a clean exit 0 with
 * non-empty stdout injects; everything else is "no brief".
 */
export function shouldInject(stdout: string, exitCode: number | null): boolean {
  return exitCode === 0 && stdout.trim().length > 0;
}

/**
 * Guard the injected text: cap it (the session-start context is a
 * budget) and refuse anything that is not plain text (the kit emits
 * rendered text in this mode — a JSON blob would mean the wrong flag
 * was passed to `kit context`, and injecting raw JSON as context is
 * worse than nothing).
 */
export const SESSION_HOOK_CHAR_CAP = 4000;

export function sanitizeBrief(stdout: string): string {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) return '';
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return '';
  if (trimmed.length <= SESSION_HOOK_CHAR_CAP) return trimmed;
  return `${trimmed.slice(0, SESSION_HOOK_CHAR_CAP)}\n… (brief capped at ${SESSION_HOOK_CHAR_CAP} chars)`;
}

/** The argv the hook runs (kept here so tests and hooks.json agree). */
export const KIT_CONTEXT_SESSION_ARGV: readonly string[] = ['context', '--session'];
