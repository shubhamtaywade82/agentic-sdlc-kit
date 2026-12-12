// plugins/sdlc-dashboard/src/snapshot/types.ts
//
// Local mirror of the kit's DashboardSnapshot v1 (packages/contracts/src/
// dashboard/snapshot.ts). The hooks module may import only its own files
// and 'claude-code', so it cannot import the contracts package; a test
// keeps this mirror and the contract in step (tests/snapshot-parity.test.ts).

export const SNAPSHOT_SCHEMA_VERSION = 1;

export type SectionStatus = 'ok' | 'partial' | 'unavailable';
export type WorkflowStatus = 'pending' | 'in_progress' | 'blocked' | 'completed' | 'failed';
export type RequiredAction =
  | 'feature.start'
  | 'task.red'
  | 'task.green'
  | 'task.refactor'
  | 'feature.verify'
  | 'run.completed'
  | 'review.start'
  | 'review.collect'
  | 'review.analyze'
  | 'review.resolve'
  | 'review.verify';
export type TddPhase = 'red' | 'green' | 'refactor';
export type JournalAnchor = 'match' | 'absent' | 'truncated';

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

export interface RunTasksSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly counts: TaskCounts | null;
}

export interface RunJournalSnapshot {
  readonly status: SectionStatus;
  readonly reason?: string;
  readonly eventCount: number | null;
  readonly anchor: JournalAnchor | null;
  readonly lastEventKind: string | null;
  readonly lastEventAt: string | null;
}

export interface RunSnapshot {
  readonly featureId: string;
  readonly status: WorkflowStatus;
  readonly requiredAction: RequiredAction;
  readonly taskId?: string;
  readonly phase?: TddPhase;
  readonly nextInvocation: string;
  readonly blockingQuestions: string[];
  readonly tasks: RunTasksSnapshot;
  readonly journal: RunJournalSnapshot;
}

export interface DashboardSnapshot {
  readonly schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION;
  readonly generatedAt: string;
  readonly repository: RepositorySnapshot;
  readonly runs: {
    readonly status: SectionStatus;
    readonly reason?: string;
    readonly items: RunSnapshot[];
  };
}
