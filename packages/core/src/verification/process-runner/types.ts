// packages/core/src/verification/process-runner/types.ts
// Public shapes of the process runner: options, the per-command outcome, the structured result,
// and the executor seam tests inject through.

import type { CheckStatus } from '@agentic-sdlc-kit/contracts';
import type { FailureClassification } from '../classification.js';
import type { IsolationRequest } from '../isolated-execution.js';
import type { VerificationRunOptions } from '../runner.js';

export interface ProcessRunOptions extends VerificationRunOptions {
  cwd?: string;
  timeoutMs?: number;
  /** Maximum bytes of stdout/stderr to accumulate before truncating. Default: 10 MB. */
  maxOutputBytes?: number;
  /**
   * Execution isolation (roadmap Phase 8, issue #49): when present, commands
   * route through the container driver per the profile's decision. Absent →
   * host execution, exactly as before (isolation is opt-in).
   */
  isolation?: IsolationRequest;
}

export interface CommandOutcome {
  readonly status: CheckStatus;
  readonly exitCode: number | null;
  readonly durationMs: number;
  readonly output: string;
  readonly truncated: boolean;
  readonly timedOut: boolean;
  readonly spawnError?: string;
}

/**
 * Structured result of a single task-targeted verification command
 * (ADR-0018 P1: task-scoped Red evidence). `classification` is `null`
 * when the command succeeded; on failure it carries the structured
 * failure mode that the TDD phase gate consumes.
 */
export interface ProcessResult {
  readonly exitCode: number | null;
  /** Bounded, combined stdout+stderr (same bound as profile checks). */
  readonly output: string;
  readonly durationMs: number;
  readonly truncated: boolean;
  readonly timedOut: boolean;
  /**
   * Set when the process never ran (missing binary, spawn failure):
   * distinguishes "ran and failed" from "could not run" for advisory
   * consumers (per-edit quick checks). The failure classification is
   * still produced from the spawn error either way.
   */
  readonly spawnError?: string;
  /** `null` on success (exit 0); a failure classification otherwise. */
  readonly classification: FailureClassification | null;
  /** Short human-readable derivation, recorded with the evidence. */
  readonly reason: string;
  /**
   * WHERE the command ran (issue #49): the same `isolation:` evidence line
   * the report path records — `isolation: container (...)` or the advisory
   * fallback note. Present only when an isolation request shaped the run.
   */
  readonly isolation?: string;
}

/** How one command is executed: the module seam tests inject a fake through. */
export type CommandExecutor = (
  cmd: readonly string[],
  cwd: string,
  timeoutMs: number,
  maxOutputBytes: number,
) => Promise<CommandOutcome>;
