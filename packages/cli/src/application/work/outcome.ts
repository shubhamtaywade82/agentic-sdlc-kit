// packages/cli/src/application/work/outcome.ts
//
// Records the WorkOutcome of ungoverned read-only work (ADR-0058). A governed
// run (feature, fix) never gets one: KitCompletionVerdict decides it (D11).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  GovernedRunKindSchema,
  WorkOutcomeSchema,
  type EvidenceRecord,
  type WorkOutcome,
  type WorkOutcomeStatus,
  type WorkRoute,
} from '@agentic-sdlc-kit/contracts';
import { assertSafeIdSegment, kitStateRoot } from '@agentic-sdlc-kit/core';
import { verifyReadonly, type ReadonlyRoute, type VerifyReport } from './readonly.js';

/** The route to store with the baseline, or undefined when a governed run decides completion. */
export function routeForOutcome(route: WorkRoute): ReadonlyRoute | undefined {
  const kind = route.kinds[0]?.kind;
  // governedRun follows kinds[0] only; a governed secondary kind (review + fix) must also stay under the verdict.
  const anyGoverned = route.kinds.some((entry) => GovernedRunKindSchema.safeParse(entry.kind).success);
  if (kind === undefined || route.governedRun !== null || anyGoverned) return undefined;
  return {
    requestId: `work-${Date.now()}`,
    kind,
    maturity: route.maturity,
    verification: route.verification,
  };
}

interface Assessment {
  readonly status: WorkOutcomeStatus;
  readonly limitation?: string;
}

function assess(route: ReadonlyRoute, report: VerifyReport): Assessment {
  const { baseline, citations } = report;
  const partial = (limitation: string): Assessment => ({
    status: 'partially-completed',
    limitation,
  });
  if (baseline !== 'recorded') return partial(`The read-only baseline is ${baseline}.`);
  if (!treeUnchanged(report)) return { status: 'failed' };
  if (citations === null) return partial('Citations were not checked: no explanation was given.');
  if (citations.invalid.length > 0) return { status: 'failed' };
  if (citations.checked === 0) return partial('The explanation has no source reference to check.');
  if (route.verification !== 'evidence-citations') {
    return partial(`No evidence check is implemented for the ${route.verification} profile.`);
  }
  return { status: 'completed' };
}

function treeUnchanged(report: VerifyReport): boolean {
  return report.headUnchanged === true && report.changed.length === 0;
}

function evidenceFrom(report: VerifyReport, recordedAt: string): EvidenceRecord[] {
  const { citations, headUnchanged, changed } = report;
  if (report.baseline !== 'recorded') return [];
  const tree: EvidenceRecord = {
    id: 'working-tree',
    type: 'check',
    subject: 'Working tree compared with the read-only baseline',
    result: { headUnchanged, changed },
    supportsCompletion: treeUnchanged(report),
    limitations: [...report.limitations],
    recordedAt,
  };
  if (citations === null || citations.checked === 0) return [tree];
  const cited: EvidenceRecord = {
    id: 'citations',
    type: 'citation',
    subject: 'Source references in the explanation',
    result: citations,
    supportsCompletion: citations.invalid.length === 0,
    limitations: [],
    recordedAt,
  };
  return [tree, cited];
}

/** Maps a verify report to its outcome; null for a governed kind. Missing evidence is never `completed`. */
export function readonlyOutcome(route: ReadonlyRoute, report: VerifyReport): WorkOutcome | null {
  if (GovernedRunKindSchema.safeParse(route.kind).success) return null;
  const { status, limitation } = assess(route, report);
  const recordedAt = new Date().toISOString();
  return {
    schemaVersion: 1,
    ...route,
    status,
    evidence: evidenceFrom(report, recordedAt),
    limitations: [...report.limitations, ...(limitation === undefined ? [] : [limitation])],
    recordedAt,
  };
}

/** Writes the outcome to Kit state; throws on an unsafe requestId or an invalid outcome. */
export async function recordOutcome(
  projectRoot: string,
  outcome: WorkOutcome,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  assertSafeIdSegment(outcome.requestId, 'request id');
  const valid = WorkOutcomeSchema.parse(outcome);
  const dir = path.join(kitStateRoot(projectRoot, env), 'state', 'work-outcomes');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, `${valid.requestId}.json`),
    `${JSON.stringify(valid, null, 2)}\n`,
  );
}

/** Verifies read-only work and records its outcome when the baseline carries an ungoverned route. */
export async function verifyAndRecord(
  projectRoot: string,
  explanation: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<VerifyReport> {
  const { report, route } = await verifyReadonly(projectRoot, explanation, env);
  const outcome = route === undefined ? null : readonlyOutcome(route, report);
  if (outcome !== null) await recordOutcome(projectRoot, outcome, env);
  return { ...report, outcome };
}
