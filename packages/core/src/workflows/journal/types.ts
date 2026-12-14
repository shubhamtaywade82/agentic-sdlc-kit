import type { JournalActor, JournalEventKind } from '@agentic-sdlc-kit/contracts';

/** What the caller provides; seq/prevHash/hash are owned by the journal. */
export interface JournalAppendInput {
  readonly featureId: string;
  readonly taskId?: string;
  readonly kind: JournalEventKind;
  readonly actor: JournalActor;
  /** Pre-redacted, bounded detail. Strings are re-redacted defensively. */
  readonly payload: Record<string, unknown>;
  /** Defaults to now; overridable for deterministic tests. */
  readonly ts?: string;
}

export interface JournalVerification {
  readonly eventCount: number;
  /** The last verified hash — an anchor callers may record externally. */
  readonly lastHash: string | undefined;
  /**
   * Tail-truncation verdict (WF-05): 'match' when the journal's tail
   * equals the persisted anchor, 'absent' when no anchor was ever
   * persisted (pre-WF-05 runs, or every anchor write failed), and
   * 'truncated' when the anchor records a tail the journal no longer
   * has — the chain re-verifies after truncation (the algorithm is
   * public), but the mismatch is the evidence.
   */
  readonly anchor: 'match' | 'absent' | 'truncated';
  /** The persisted anchor, when one exists. */
  readonly anchorHash: string | undefined;
}
