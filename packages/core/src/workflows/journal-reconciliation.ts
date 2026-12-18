// packages/core/src/workflows/journal-reconciliation.ts
//
// WF-01(b): reconcile the run STATE (the authority for phases)
// against the JOURNAL (the tamper-evident, independently-hashed
// record) at finalize.
//
// The state alone — even hash-chained (WF-01a, #251) — is written by
// the same hand that could forge it: unkeyed hashes can be recomputed
// by an attacker with file-write access. The journal is the one chain
// the state does not control: a full journal rewrite passes --verify
// only if the attacker also re-chains it coherently AND rewrites the
// anchor (WF-01c, #240) — and the journal is appended at run time in
// the same process that advanced the phase, so an honest run ALWAYS
// leaves a phase.recorded event for every qualifying record. A state
// record with no journal counterpart is therefore either a forged
// chain or a deleted journal — both must refuse completion (audit
// WF-01, High).
//
// Qualifying record: one of the three advancing attempts of a
// completed task's RGR chain — red/failed, green/passed,
// refactor/passed (in order). Rejected and failed attempts are
// historical, not qualifying; strength records are audited separately
// (ADR-0022).

import { Errors, type Result } from '@agentic-sdlc-kit/contracts';
import type { TddStepRecord } from '../tdd/cycle.js';
import type { FeatureRunState } from './tdd-run-store.js';
import { readJournal } from './journal.js';

/** The three advancing attempts of a Red→Green→Refactor chain, in order. */
function qualifyingRecords(records: readonly TddStepRecord[]): TddStepRecord[] {
  const out: TddStepRecord[] = [];
  for (const record of records) {
    const isQualifying =
      (record.phase === 'red' && record.status === 'failed') ||
      (record.phase === 'green' && record.status === 'passed') ||
      (record.phase === 'baseline' && record.status === 'passed') ||
      (record.phase === 'refactor' && record.status === 'passed');
    if (isQualifying) out.push(record);
  }
  return out;
}

export interface ReconciliationFinding {
  readonly taskId: string;
  readonly phase: string;
  readonly status: string;
  readonly kind: 'missing-journal-event' | 'journal-unreadable';
  readonly message: string;
}

export interface ReconciliationResult {
  /** Findings that block completion (missing journal counterparts). */
  readonly blocking: ReadonlyArray<ReconciliationFinding>;
  /**
   * Advisory findings: tasks whose state records are fully unhashed
   * (pre-WF-01a history) — reconciled anyway, but the reviewer sees
   * that the state chain itself cannot be re-verified.
   */
  readonly warnings: ReadonlyArray<ReconciliationFinding>;
}

/**
 * Require a journal `phase.recorded` event for every qualifying state
 * record of every completed task. Called at finalize — completion is
 * the moment the product's core claim ("the agent cannot mark its own
 * work done") must hold.
 */
export async function reconcileStateWithJournal(
  projectRoot: string,
  featureId: string,
  state: FeatureRunState,
): Promise<Result<ReconciliationResult>> {
  // Nothing to reconcile until a task claims completion: finalize's
  // earlier gates handle incomplete tasks, and a run with no completed
  // task makes no completion claim the journal must confirm.
  const hasCompletedTask = Object.values(state.tasks).some((t) => t.phase === 'completed');
  if (!hasCompletedTask) {
    return { ok: true, value: { blocking: [], warnings: [] } };
  }

  const journalRes = await readJournal(projectRoot, featureId);
  if (!journalRes.ok) {
    // Fail closed, but as a distinct finding per completed task: the
    // journal is missing/unreadable, so no qualifying record can be
    // confirmed against it.
    const finding: ReconciliationFinding = {
      taskId: '*',
      phase: '*',
      status: '*',
      kind: 'journal-unreadable',
      message:
        `the execution journal for ${featureId} is missing or unreadable — ` +
        `every qualifying phase record is unconfirmed against it`,
    };
    return { ok: true, value: { blocking: [finding], warnings: [] } };
  }

  // Index journal phase.recorded events by taskId+phase+status.
  const recorded = new Set<string>();
  for (const event of journalRes.value) {
    if (event.kind !== 'phase.recorded') continue;
    const taskId = event.taskId ?? '';
    const phase = String(event.payload['phase'] ?? '');
    const status = String(event.payload['status'] ?? '');
    recorded.add(`${taskId}|${phase}|${status}`);
  }

  const blocking: ReconciliationFinding[] = [];
  const warnings: ReconciliationFinding[] = [];

  for (const [taskId, task] of Object.entries(state.tasks)) {
    if (task.phase !== 'completed') continue;
    for (const record of qualifyingRecords(task.records)) {
      const key = `${taskId}|${record.phase}|${record.status}`;
      if (!recorded.has(key)) {
        blocking.push({
          taskId,
          phase: record.phase,
          status: record.status,
          kind: 'missing-journal-event',
          message:
            `task ${taskId} claims a qualifying ${record.phase}/${record.status} record ` +
            `the journal never saw — the state was forged or the journal was truncated`,
        });
      }
    }
  }

  return { ok: true, value: { blocking, warnings } };
}

/**
 * Finalize-time wrapper: returns the refusal error when any qualifying
 * record is unconfirmed, so the caller can fail closed with one
 * coherent message (WF-01b).
 */
export async function refuseUnconfirmedEvidence(
  projectRoot: string,
  featureId: string,
  state: FeatureRunState,
): Promise<Result<true>> {
  const res = await reconcileStateWithJournal(projectRoot, featureId, state);
  if (!res.ok) return res;
  if (res.value.blocking.length === 0) return { ok: true, value: true };
  const details = res.value.blocking.map((f) => f.message).join('; ');
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Journal reconciliation refused completion for ${featureId}: ` +
        `${details}. (WF-01b: every qualifying state record needs its ` +
        `journal phase.recorded counterpart — run \`kit journal ${featureId} --verify\`.)`,
    ),
  };
}
