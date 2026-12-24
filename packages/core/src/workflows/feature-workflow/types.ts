// packages/core/src/workflows/feature-workflow/types.ts
//
// Request and report shapes of the phase-driven feature workflow.

import type {
  FeatureSpecification,
  ImplementationPlan,
  JournalActor,
  VerificationReport,
} from '@agentic-sdlc-kit/contracts';
import type { StrengthExecutor } from '../../tdd/strength.js';
import type { CompletionVerdictReport } from '../../work/issue-completion-verdict.js';
import type { TaskRunState } from '../tdd-run-store.js';

export interface FeatureWorkflowOptions {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly dryRun?: boolean;
  /** Where the verdict signing key lives. Default: the user's Kit config directory. */
  readonly userConfigDir?: string;
  /**
   * Who invoked the kit, recorded in the execution journal (ADR-0021
   * §3). The kit cannot infer agent vs. human at the CLI boundary; the
   * host declares itself. Default: an undeclared human.
   */
  readonly actor?: JournalActor;
}

export interface TddPhaseRequest {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly taskId: string;
  readonly phase: 'red' | 'green' | 'refactor' | 'baseline';
  /**
   * Bounded execution time for the task's verification command
   * (default 60s). Exceeding it classifies the attempt as `timeout`,
   * which never satisfies a phase invariant.
   */
  readonly timeoutMs?: number;
  /** Journal actor (see FeatureWorkflowOptions.actor). */
  readonly actor?: JournalActor;
}

/**
 * Test-strength (mutation) phase request (ADR-0022). Runs AFTER a
 * task completes its Red -> Green -> Refactor chain: the budget and
 * settings come from the profile's `verification.strength` section;
 * `scope: diff` restricts mutation to the task's planned likelyFiles.
 * The executor is injectable for offline tests.
 */
export interface StrengthPhaseRequest {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly taskId: string;
  readonly actor?: JournalActor;
  /** Overrides the profile settings (CLI `--threshold`/`--budget-ms`); tests. */
  readonly overrides?: Partial<
    Pick<StrengthPhaseOverrides, 'threshold' | 'budgetMs' | 'scope' | 'gateMode'>
  >;
  readonly executor?: StrengthExecutor;
}

export interface StrengthPhaseOverrides {
  readonly threshold: number;
  readonly budgetMs: number;
  readonly scope: 'diff' | 'suite';
  readonly gateMode: 'warn' | 'enforce';
}

export interface FeatureRunReport {
  readonly featureId: string;
  readonly status: 'passed' | 'failed';
  readonly spec: FeatureSpecification;
  readonly plan: ImplementationPlan;
  readonly tasksExecuted: string[];
  /** Persisted Red -> Green -> Refactor evidence per executed task. */
  readonly tddEvidence: readonly TaskRunState[];
  readonly verification: VerificationReport;
  /** Whether a signed completion verdict was issued; absent on a dry run. */
  readonly completionVerdict?: CompletionVerdictReport;
  readonly durationMs: number;
}

/** A human-approved exception to the Red requirement (SPEC §7.6). */
export interface RedExceptionRequest {
  readonly featureId: string;
  readonly projectRoot: string;
  readonly taskId: string;
  readonly approvedBy: string;
  readonly reason: string;
  readonly actor?: JournalActor;
  readonly authorization?: {
    readonly mechanism: string;
    readonly trustLevel: string;
    readonly requestId: string;
    readonly outcome: string;
  };
}
