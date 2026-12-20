// packages/core/src/workflows/feature-workflow/tdd-phase/shapes.ts
//
// The shapes a TDD phase passes between its steps: the target it loads, the task it verifies, the
// attempt it runs, and the run it records.

import type { ImplementationPlan } from '@agentic-sdlc-kit/contracts';
import type { TddSession, TddStepVerification } from '../../../tdd/cycle.js';
import type { ProcessResult } from '../../../verification/process-runner.js';
import type { FeatureRunState, TaskRunState } from '../../tdd-run-store.js';
import type { EvidenceBinding } from '../evidence.js';
import type { TddPhaseRequest } from '../types.js';

export type PlanTask = ImplementationPlan['tasks'][number];
export type PlanVerification = NonNullable<PlanTask['verification']>;
export type AdvanceOutcome = ReturnType<TddSession['advance']>;

export interface PhaseTarget {
  readonly state: FeatureRunState;
  readonly task: TaskRunState;
}

/** A task the plan can verify: its own command, its planned files, and the plan it came from. */
export interface VerifiableTask {
  readonly plan: ImplementationPlan;
  readonly command: PlanVerification['command'];
  readonly likelyFiles: PlanTask['likelyFiles'];
}

/** A plan task, with the plan it came from. Baseline and full-profile checks need no task command. */
export interface PlannedTask {
  readonly plan: ImplementationPlan;
  readonly likelyFiles: PlanTask['likelyFiles'];
}

/** One executed verification attempt, normalized for the phase invariant and the journal. */
export interface PhaseAttempt {
  readonly result: ProcessResult;
  readonly status: 'passed' | 'failed';
  readonly verification: TddStepVerification;
  readonly evidence: string;
  readonly evidenceId: string;
}

/** Everything a phase needs once the attempt has run. */
export interface PhaseRun {
  readonly request: TddPhaseRequest;
  readonly state: FeatureRunState;
  readonly task: TaskRunState;
  readonly session: TddSession;
  readonly attempt: PhaseAttempt;
  readonly binding: EvidenceBinding;
}
