// packages/core/src/planning/criteria-lock/accept/types.ts
//
// Types of one criteria acceptance: the caller's options, the report it returns, and the state and
// outcome the report is built from.

import type {
  CriteriaDrift,
  CriteriaLock,
  ImplementationPlan,
  JournalActor,
} from '@agentic-sdlc-kit/contracts';

export interface AcceptCriteriaOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  /** The DECLARED actor (ADR-0021); anything other than human refuses. */
  readonly actor: JournalActor;
  /** Render the diff and verify preconditions without re-locking. */
  readonly preview?: boolean;
  /** Host-attested authorization metadata (Workstream B). Recorded in the audit trail; not used as authorization. */
  readonly authorization?: {
    readonly mechanism: string;
    readonly trustLevel: string;
    readonly requestId: string;
    readonly outcome: string;
  };
}

export interface AcceptCriteriaReport {
  readonly featureId: string;
  /** The drift being accepted (empty when the lock already matches). */
  readonly drift: readonly CriteriaDrift[];
  /** Human-readable drift + criteria diff lines, ready to print. */
  readonly report: readonly string[];
  /** Hash of the lock being replaced; null when none could be read. */
  readonly previousLockHash: string | null;
  /** Hash of the lock written by this acceptance; null in preview mode. */
  readonly lockHash: string | null;
  readonly preview: boolean;
  /** True when nothing needed to change (no drift, anchor consistent). */
  readonly noOp: boolean;
  /** Repair note when only the journal anchor was missing (no re-lock). */
  readonly anchorRepaired: boolean;
}

/** What an acceptance decides over: the plan, the lock on disk, the anchor, and the drift between them. */
export interface AcceptState {
  readonly featureId: string;
  readonly plan: ImplementationPlan;
  readonly existing: CriteriaLock;
  readonly journaledHash: string | undefined;
  readonly drift: CriteriaDrift[];
  readonly report: string[];
}

/** The outcome fields of a report. */
export interface AcceptOutcome {
  readonly previousLockHash: string | null;
  readonly lockHash: string | null;
  readonly preview: boolean;
  readonly noOp: boolean;
  readonly anchorRepaired: boolean;
}
