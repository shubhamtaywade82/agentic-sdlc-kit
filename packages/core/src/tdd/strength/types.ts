// packages/core/src/tdd/strength/types.ts
// Shared shapes of the strength measurement: the executor contract, the tool spec, the parse
// result and the run request.

import type { MutationTool, StrengthSettings } from '@agentic-sdlc-kit/contracts';

/**
 * Minimal process executor contract. The default implementation runs
 * the command with shell:false and a bounded timeout; tests inject a
 * fake to exercise budget and parsing behavior offline.
 */
export type StrengthExecutor = (
  command: readonly string[],
  opts: { cwd: string; timeoutMs: number },
) => Promise<{
  exitCode: number | null;
  output: string;
  timedOut: boolean;
  durationMs: number;
  spawnError?: string;
}>;

/** What one executor run reported. */
export type StrengthOutcome = Awaited<ReturnType<StrengthExecutor>>;

/** Stack → mutation tool + base command (shell:false argv arrays). */
export interface MutationToolSpec {
  readonly tool: MutationTool;
  readonly command: readonly string[];
}

/** Tool-specific output parsers. Each returns score/killed/survived or null. */
export interface MutationScoreParse {
  readonly score: number;
  readonly killed: number;
  readonly generated: number;
}

export interface StrengthRunRequest {
  readonly cwd: string;
  readonly stack: string;
  readonly settings: StrengthSettings;
  /** Task-scoped files for `scope: diff` (from the plan's likelyFiles). */
  readonly scopeFiles?: readonly string[];
  readonly packageManager?: string;
  readonly taskId?: string;
  /** Defaults to a shell:false executor; tests inject a fake. */
  readonly executor?: StrengthExecutor;
}
