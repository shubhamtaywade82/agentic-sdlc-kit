// packages/core/src/verification/process-runner/limits.ts
// Time and output bounds for command execution.

export const DEFAULT_MAX_OUTPUT_BYTES = 10 * 1024 * 1024; // 10 MB

/** Per-command timeout when nothing overrides it. */
export const DEFAULT_COMMAND_TIMEOUT_MS = 180_000;

/**
 * The timeout the runner enforces. The protocol advertises the same value
 * (NextAction.constraints), so both read this one function. A malformed
 * KIT_TIMEOUT_MS falls back to the default, never to NaN.
 */
export function resolveCommandTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.KIT_TIMEOUT_MS;
  if (raw === undefined || raw.trim() === '') return DEFAULT_COMMAND_TIMEOUT_MS;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_COMMAND_TIMEOUT_MS;
}

/** The timeout the runner enforces when isolation caps it below the command bound. */
export function clampTimeout(commandTimeoutMs: number, profileTimeoutMs: number): number {
  return Math.min(commandTimeoutMs, profileTimeoutMs);
}
