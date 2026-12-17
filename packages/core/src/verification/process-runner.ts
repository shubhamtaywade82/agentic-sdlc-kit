// packages/core/src/verification/process-runner.ts
//
// Safe process executor using shell: false, argument array, bounded timeouts,
// and one process group per command. Invariant (SECURITY.md §1): Commands must
// NEVER be passed through a shell interpreter.
//
// Implementation lives in verification/process-runner/ (types, limits, outcome,
// execute, isolation, runner). This file keeps the public surface.

export type {
  CommandExecutor,
  CommandOutcome,
  ProcessResult,
  ProcessRunOptions,
} from './process-runner/types.js';
export { DEFAULT_COMMAND_TIMEOUT_MS, resolveCommandTimeoutMs } from './process-runner/limits.js';
export { ProcessVerificationRunner } from './process-runner/runner.js';
