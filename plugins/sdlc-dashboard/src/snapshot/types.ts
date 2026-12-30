// plugins/sdlc-dashboard/src/snapshot/types.ts
//
// Local mirror of the kit's DashboardSnapshot v2 (packages/contracts/src/
// dashboard/). The hooks module may import only its own files and
// 'claude-code', so it cannot import the contracts package; a parity test
// keeps this mirror and the contract in step (tests/snapshot-parity.test.ts).

export const SNAPSHOT_SCHEMA_VERSION = 2;
/** Events per run the kit sends in the feed and governance lists. */
export const RUN_EVENT_WINDOW = 20;

export type SectionStatus = 'ok' | 'partial' | 'unavailable';
export type WorkflowStatus = 'pending' | 'in_progress' | 'blocked' | 'completed' | 'failed';
export type RequiredAction =
  | 'feature.start'
  | 'agent.clarification-proposal'
  | 'task.red'
  | 'task.green'
  | 'task.refactor'
  | 'task.baseline'
  | 'feature.verify'
  | 'run.completed'
  | 'review.start'
  | 'review.collect'
  | 'review.analyze'
  | 'review.resolve'
  | 'review.verify'
  | 'human.clarification';
export type TddPhase = 'red' | 'green' | 'refactor' | 'baseline';
export type TaskPhase = TddPhase | 'completed';
export type TaskState = 'pending' | 'running' | 'blocked' | 'failed' | 'verified' | 'unknown';
export type CheckFreshness = 'fresh' | 'stale' | 'unbound' | 'unavailable';
export type JournalAnchor = 'match' | 'absent' | 'truncated';
export type ActorKind = 'agent' | 'human' | 'kit';
export type Severity = 'P0' | 'P1' | 'P2' | 'P3' | 'Nit';
export type ReviewStage = 'collect' | 'analyze' | 'resolve' | 'verify' | 'completed';

export interface RepositorySnapshot {
  readonly status: SectionStatus;
  readonly root: string | null;
  readonly branch: string | null;
  readonly headSha: string | null;
  readonly reason?: string;
}

export interface TaskCounts {
  readonly total: number | null;
  readonly completed: number;
  readonly running: number;
  readonly pending: number | null;
}

export type CheckExit = { readonly kind: 'zero' } | { readonly kind: 'nonzero'; readonly classification: string };

export interface CheckSnapshot {
  readonly phase: TddPhase;
  readonly status: 'passed' | 'failed';
  readonly gate: 'satisfied' | 'rejected';
  readonly verdict: 'PASS' | 'FAIL' | null;
  readonly command: readonly string[] | null;
  readonly exit: CheckExit | null;
  readonly reason: string | null;
  readonly timestamp: string;
  readonly freshness: CheckFreshness;
  readonly headSha: string | null;
  readonly diffFingerprint: string | null;
  readonly evidenceRef: string | null;
}

export interface TaskSnapshot {
  readonly id: string;
  readonly description: string | null;
  readonly dependencies: readonly string[] | null;
  readonly blockedBy: readonly string[];
  readonly state: TaskState;
  readonly phase: TaskPhase | null;
  readonly reason: string | null;
  readonly active: boolean;
  readonly checks: readonly CheckSnapshot[];
}

export interface RunTasksSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly counts: TaskCounts | null;
  readonly items: readonly TaskSnapshot[];
}

export interface RunCheckpointSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly savedAt: string | null;
  readonly inSync: boolean | null;
}

export interface RunJournalSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly eventCount: number | null;
  readonly anchor: JournalAnchor | null;
  readonly lastEventKind: string | null;
  readonly lastEventAt: string | null;
}

export interface JournalEventItem {
  readonly seq: number;
  readonly ts: string;
  readonly kind: string;
  readonly actorKind: ActorKind;
  readonly taskId: string | null;
  readonly hash: string;
}

export interface RunEventsSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly items: readonly JournalEventItem[];
}

export interface RunGovernanceSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly items: readonly JournalEventItem[];
}

export interface RunSnapshot {
  readonly featureId: string;
  readonly status: WorkflowStatus;
  readonly requiredAction: RequiredAction;
  readonly taskId?: string;
  readonly phase?: TddPhase;
  readonly nextInvocation: string;
  readonly blockingQuestions: readonly string[];
  readonly tasks: RunTasksSnapshot;
  readonly checkpoint: RunCheckpointSnapshot;
  readonly journal: RunJournalSnapshot;
  readonly events: RunEventsSnapshot;
  readonly governance: RunGovernanceSnapshot;
}

export interface SeverityCounts {
  readonly P0: number;
  readonly P1: number;
  readonly P2: number;
  readonly P3: number;
  readonly Nit: number;
}

export interface ReviewFindingSnapshot {
  readonly id: string;
  readonly severity: Severity;
  readonly axis: 'standards' | 'specification';
  readonly disposition: 'open' | 'fixed-pending-verify' | 'fixed' | 'waived';
  readonly adjudication: 'confirmed' | 'hypothesis' | 'rejected';
  readonly title: string;
  readonly path: string;
  readonly line: number | null;
}

export interface ReviewRunSnapshot {
  readonly runId: string;
  readonly stage: ReviewStage;
  readonly revision: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly counts: {
    readonly total: number;
    readonly confirmedOpen: number;
    readonly hypotheses: number;
    readonly waived: number;
    readonly fixed: number;
  };
  readonly confirmedOpenBySeverity: SeverityCounts;
  readonly findings: readonly ReviewFindingSnapshot[];
}

export interface ReviewsSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly items: readonly ReviewRunSnapshot[];
}

export interface DashboardSnapshot {
  readonly schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION;
  readonly generatedAt: string;
  readonly repository: RepositorySnapshot;
  readonly runs: {
    readonly status: SectionStatus;
    readonly reason?: string;
    readonly items: readonly RunSnapshot[];
  };
  readonly reviews: ReviewsSnapshot;
}
