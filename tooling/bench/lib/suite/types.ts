// tooling/bench/lib/suite/types.ts
// Suite schema types, the closed vocabularies, and the error every suite failure throws.

export class SuiteError extends Error {}

export const WORKFLOWS = ['feature', 'fix', 'refactor'] as const;
export type BenchWorkflow = (typeof WORKFLOWS)[number];

export const STACKS_WITH_TEMPLATES = ['node-typescript', 'python'] as const;
export type BenchStack = (typeof STACKS_WITH_TEMPLATES)[number];

/** The pinned model configuration recorded in every report (used by a
 * provider driver; the scripted driver records it as "would-be"). */
export interface ModelConfig {
  readonly provider: string;
  readonly model: string;
  readonly temperature: number;
  readonly maxTurns: number;
  readonly tokenBudget: number;
}

export interface BenchTaskDef {
  /** Stable corpus id (used in reports, baselines, and rotation notes). */
  readonly id: string;
  readonly workflow: BenchWorkflow;
  readonly stack: BenchStack;
  readonly title: string;
  /** Ticket text as an agent would receive it. */
  readonly ticket: string;
  readonly acceptanceCriteria: readonly string[];
  /** The content the scripted agent must produce at green. */
  readonly expected: string;
  /** Wrong solutions the scripted agent tries first (exercises retries). */
  readonly failedAttempts?: readonly string[];
  /** The scripted agent never produces the solution — the task MUST fail
   * (pins the harness's ability to score a lying agent as failed). */
  readonly neverSolves?: boolean;
  /** Hold-out tasks: excluded from prompt/workflow tuning; rotation pool. */
  readonly holdout?: boolean;
}

export interface BenchSuite {
  readonly suite: string;
  readonly version: number;
  readonly description: string;
  readonly driver: string;
  readonly modelConfig: ModelConfig;
  readonly defaults: { readonly maxPhaseAttempts: number };
  readonly tasks: readonly BenchTaskDef[];
}
