// packages/core/src/workflows/review/review-workflow/types.ts
//
// Input contracts for each review-workflow transition.

import type {
  CodeIntelProvenance,
  JournalActor,
  ReviewCiEvidence,
  ReviewFinding,
  ScannerRunSummary,
} from '@agentic-sdlc-kit/contracts';
import type { ChangeSignificance, ReviewerIdentity } from '../../../review/independence.js';

export interface StartReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly revision: string;
  readonly files: readonly string[];
  readonly specPath?: string;
  readonly actor?: JournalActor;
  /**
   * SPEC §10.1 opt-in: declaring `significant` turns on the independence
   * gate — the implementer and reviewer identities must then be declared
   * and differ in agent or model. Undeclared callers keep the current
   * behavior (hosts opt in; the review contract is enforced where it is
   * declared).
   */
  readonly significance?: ChangeSignificance;
  readonly implementer?: ReviewerIdentity;
  readonly reviewer?: ReviewerIdentity;
}

export interface CollectReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly scannerRuns: readonly ScannerRunSummary[];
  readonly findings: readonly ReviewFinding[];
  readonly codeIntelProvenance?: CodeIntelProvenance;
  /** CI checks observed for the pinned revision; a check from another revision is refused. */
  readonly ciEvidence?: ReviewCiEvidence;
  /** Digest of the reviewed content, computed by the caller at collect time. */
  readonly contentFingerprint?: string;
  readonly actor?: JournalActor;
}

export interface AnalyzeReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly standardsAssessment: string;
  readonly specificationAssessment: string;
  readonly findings: readonly ReviewFinding[];
  readonly actor?: JournalActor;
}

export interface ResolveReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly findingId: string;
  readonly disposition: 'fixed' | 'waived';
  readonly waiverReason?: string;
  readonly actor?: JournalActor;
  readonly authorization?: {
    readonly mechanism: string;
    readonly trustLevel: string;
    readonly requestId: string;
    readonly outcome: string;
  };
}

export interface VerifyReviewInput {
  readonly projectRoot: string;
  readonly runId: string;
  readonly currentRevision: string;
  /** Digest of the content as it is now; must equal the fingerprint recorded at collect. */
  readonly currentFingerprint: string;
  readonly actor?: JournalActor;
}
