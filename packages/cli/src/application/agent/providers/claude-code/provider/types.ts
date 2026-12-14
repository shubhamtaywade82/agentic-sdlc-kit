// packages/cli/src/application/agent/providers/claude-code/provider/types.ts
//
// Shared types and constants of the Claude Code provider. Options and the
// provider id are re-exported by `../provider.ts`.

import type { ChildProcess } from 'node:child_process';
import type {
  AgentExecutionResult,
  AgentProviderCapabilities,
} from '@agentic-sdlc-kit/contracts';
import type { ExecutionEventStream } from './event-stream.js';

export const PROVIDER_ID = 'claude-code' as const;

export const DEFAULT_CLI = 'claude';
export const DEFAULT_HEALTH_TIMEOUT_MS = 3_000;
export const DEFAULT_MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
export const DEFAULT_KILL_GRACE_MS = 5_000;
export const DEFAULT_RESUME_DURATION_MS = 600_000;

/**
 * Honest enforcement levels (revision C): the gateway owns the process and
 * the event counters, so duration and tool calls are gateway-enforced.
 * Claude reports token usage and cost in its final result, but the provider
 * cannot HARD-enforce them — declared best-effort and reported, never
 * claimed enforced.
 */
export const CLAUDE_CODE_BUDGET_ENFORCEMENT: AgentProviderCapabilities['budgetEnforcement'] = {
  maxDurationMs: 'gateway-enforced',
  maxToolCalls: 'gateway-enforced',
  maxInputTokens: 'best-effort',
  maxOutputTokens: 'best-effort',
  maxTotalTokens: 'best-effort',
  maxEstimatedCost: 'best-effort',
};

export interface ClaudeCodeProviderOptions {
  /** Where the gateway persists execution records (also roots the encrypted resume store). */
  readonly projectRoot: string;
  /** The claude executable. Default 'claude'. */
  readonly cliPath?: string;
  /**
   * Args inserted before the derived claude args (e.g. a fixture script path
   * when cliPath is a runtime binary). Test seam only; default none.
   */
  readonly cliArgvPrefix?: readonly string[];
  /** Probe timeout for healthCheck (default 3s). */
  readonly healthTimeoutMs?: number;
  /** Bounded output: kill the process past this many stdout+stderr bytes (default 16 MiB). */
  readonly maxOutputBytes?: number;
  /** Grace between SIGTERM and SIGKILL on cancel (default 5s). */
  readonly killGraceMs?: number;
  /** Extra env merged over process.env for the child (test seam). */
  readonly env?: Readonly<Record<string, string>>;
}

export interface RunningExecution {
  readonly child: ChildProcess;
  kill: () => void;
}

export interface ExitInfo {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

export interface SpawnContext {
  readonly executionId: string;
  readonly workflowRunId: AgentExecutionResult['workflowRunId'];
  readonly taskId: AgentExecutionResult['taskId'];
  readonly policyHash: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly stream: ExecutionEventStream;
  readonly modsNote: string | undefined;
  readonly signal: AbortSignal;
}

/**
 * The child is the user's own claude runtime and needs its own auth config,
 * so the environment is passed through; the provider injects NOTHING beyond
 * the (non-secret) test seam values. ADR-0020 §6.4: environment secrets never
 * enter the agent CONTEXT — the prompt is exactly the request's instructions.
 */
export function childEnv(env: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return { ...process.env, ...env };
}
