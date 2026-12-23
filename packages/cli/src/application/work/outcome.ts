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
import { assertSafeIdSegment, kitStateRoot, type TreeDigest } from '@agentic-sdlc-kit/core';
import {
  readonlyBaselinePath,
  verifyReadonly,
  type ReadonlyRoute,
  type VerifyReport,
} from './readonly.js';

/** Kinds whose work leaves the tree unchanged, so `kit work readonly verify` can check it. */
export const READ_ONLY_KINDS: ReadonlySet<string> = new Set([
  'explore',
  'explain',
  'research',
  'architecture-review',
  'review',
  'incident',
]);

/** core tree-digest records a path it could not read (a submodule, a nested repository, EACCES) this way. */
const UNREADABLE_DIGEST_PREFIX = 'unreadable:';

/** The route to store with the baseline, or undefined when a governed run decides completion. */
export function routeForOutcome(route: WorkRoute): ReadonlyRoute | undefined {
  const kind = route.kinds[0]?.kind;
  // Every kind must be read-only: a write kind (refactor, or a governed fix or feature) has no evidence check here.
  const allReadOnly = route.kinds.every((entry) => READ_ONLY_KINDS.has(entry.kind));
  if (kind === undefined || route.governedRun !== null || !allReadOnly) return undefined;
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

function assess(
  route: ReadonlyRoute,
  report: VerifyReport,
  unreadable: readonly string[],
): Assessment {
  const { baseline, citations } = report;
  const partial = (limitation: string): Assessment => ({
    status: 'partially-completed',
    limitation,
  });
  if (baseline !== 'recorded') return partial(`The read-only baseline is ${baseline}.`);
  if (!treeUnchanged(report)) return { status: 'failed' };
  if (unreadable.length > 0) {
    return partial(`Could not read ${unreadable.join(', ')}, so a change there was not checked.`);
  }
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

function evidenceFrom(
  report: VerifyReport,
  unreadable: readonly string[],
  recordedAt: string,
): EvidenceRecord[] {
  const { citations, headUnchanged, changed } = report;
  if (report.baseline !== 'recorded') return [];
  const tree: EvidenceRecord = {
    id: 'working-tree',
    type: 'check',
    subject: 'Working tree compared with the read-only baseline',
    result: { headUnchanged, changed },
    supportsCompletion: treeUnchanged(report) && unreadable.length === 0,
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
export function readonlyOutcome(
  route: ReadonlyRoute,
  report: VerifyReport,
  unreadable: readonly string[] = [],
): WorkOutcome | null {
  if (GovernedRunKindSchema.safeParse(route.kind).success) return null;
  const { status, limitation } = assess(route, report, unreadable);
  const recordedAt = new Date().toISOString();
  return {
    schemaVersion: 1,
    ...route,
    status,
    evidence: evidenceFrom(report, unreadable, recordedAt),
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
  const { report, route, digests } = await verifyReadonly(projectRoot, explanation, env);
  const unreadable = digests === undefined ? [] : unreadablePaths([digests.before, digests.after]);
  const outcome = route === undefined ? null : readonlyOutcome(route, report, unreadable);
  if (outcome !== null) await recordOutcome(projectRoot, outcome, env);
  return { ...report, outcome };
}

function unreadablePaths(digests: readonly TreeDigest[]): string[] {
  const paths = new Set<string>();
  for (const digest of digests) {
    for (const [file, hash] of Object.entries(digest.files)) {
      if (hash.startsWith(UNREADABLE_DIGEST_PREFIX)) paths.add(file);
    }
  }
  return [...paths].sort();
}

/**
 * Drops the stored route, so a later request that is not read-only cannot have its
 * explanation recorded under the earlier request. The baseline itself stays: the
 * scope-boundary gate reads it.
 */
export async function forgetOutcomeRoute(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const target = readonlyBaselinePath(projectRoot, env);
  let baseline: unknown;
  try {
    baseline = JSON.parse(await fs.readFile(target, 'utf8'));
  } catch {
    return; // missing or unreadable: verify stores no outcome for it anyway
  }
  if (typeof baseline !== 'object' || baseline === null || !('route' in baseline)) return;
  const { route: _route, ...rest } = baseline as Record<string, unknown>;
  await fs.writeFile(target, `${JSON.stringify(rest, null, 2)}\n`);
}
