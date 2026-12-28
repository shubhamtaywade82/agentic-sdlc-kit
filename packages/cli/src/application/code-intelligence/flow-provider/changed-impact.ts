// packages/cli/src/application/code-intelligence/flow-provider/changed-impact.ts
//
// Combines the changed-impact answers of several queries into one answer, and the caller verdict
// that goes with it.

import type { CallerVerificationSummary } from '@agentic-sdlc-kit/contracts';
import type { RfeChangedImpactPayload } from './payloads.js';
import { truncation } from './truncation.js';
import type { RfeNodeItem, RfeVerificationItem } from './wire.js';

/** The query that scopes a symbol's impact: a class name is its own anchor; anything else falls back to the query. */
export function anchorQueryFor(symbolId: string): string | undefined {
  return /^(model|service|controller|job):(.+)$/.exec(symbolId)?.[2];
}

/** One entry per caller id across the queries. The strongest verdict wins, so a confirmed caller is never shown as unverified. */
export function mergeCallers(reports: readonly RfeChangedImpactPayload[]): RfeNodeItem[] {
  const byId = new Map<string, RfeNodeItem>();
  for (const node of reports.flatMap((r) => r.directCallers)) {
    const prior = byId.get(node.id);
    if (!prior || (node.verification === 'confirmed' && prior.verification !== 'confirmed'))
      byId.set(node.id, node);
  }
  return [...byId.values()];
}

/** Newer answers mark such a caller, whatever its id; older ones list it under `source-reference:` only. */
const addedBySourceCheck = (node: RfeNodeItem): boolean =>
  node.addedFromSource === true || node.id.startsWith('source-reference:');

/** Caller files that only the source check found, each counted once however many queries or ids list them. */
function countAddedFromSource(reports: readonly RfeChangedImpactPayload[]): number {
  const callers = reports.flatMap((r) => r.directCallers);
  const fileOf = (node: RfeNodeItem): string => node.file ?? node.id;
  const alreadyHeld = new Set(callers.filter((c) => !addedBySourceCheck(c)).map(fileOf));
  return new Set(callers.map(fileOf).filter((file) => !alreadyHeld.has(file))).size;
}

/** The changed-file verdict: counts come from the merged callers, and the status from the weakest report. */
export function changedCallerVerification(
  raw: RfeChangedImpactPayload,
  reports: readonly RfeChangedImpactPayload[],
  toVerification: (item: RfeVerificationItem) => CallerVerificationSummary,
): CallerVerificationSummary | undefined {
  const summaries = reports.flatMap((r) => (r.verification ? [r.verification] : []));
  const [first] = summaries;
  if (!first) return undefined;
  const weakest = summaries.find((s) => s.status !== 'ok') ?? first;
  return toVerification({
    status: weakest.status,
    ...(weakest.reason ? { reason: weakest.reason } : {}),
    confirmed: raw.directCallers.filter((c) => c.verification === 'confirmed').length,
    unverified: raw.directCallers.filter((c) => c.verification === 'unverified').length,
    addedFromSource: countAddedFromSource(reports),
    limitations: [...new Set(summaries.flatMap((s) => s.limitations))],
  });
}

/** The union of several changed-impact answers, one per query, keeping each node once. */
export function mergeNodeLists(lists: readonly RfeNodeItem[][]): RfeNodeItem[] {
  const seen = new Map<string, RfeNodeItem>();
  for (const list of lists)
    for (const node of list) if (!seen.has(node.id)) seen.set(node.id, node);
  return [...seen.values()];
}

/** One changed-impact answer from several: the first report's snapshot, every relationship from all. */
export function mergeChangedImpact(reports: readonly RfeChangedImpactPayload[]): RfeChangedImpactPayload {
  const [first] = reports;
  if (first === undefined) throw new Error('no changed-impact report to merge');
  const from = (pick: (r: RfeChangedImpactPayload) => RfeNodeItem[]): RfeNodeItem[] =>
    mergeNodeLists(reports.map(pick));
  return {
    repository: first.repository,
    revision: first.revision,
    changedFiles: first.changedFiles,
    matchedSymbols: from((r) => r.matchedSymbols),
    directCallers: mergeCallers(reports),
    transitiveCallers: from((r) => r.transitiveCallers),
    textualReferences: from((r) => r.textualReferences ?? []),
    dataDependents: from((r) => r.dataDependents ?? []),
    relatedTests: from((r) => r.relatedTests),
    unverifiedNotes: [...new Set(reports.flatMap((r) => r.unverifiedNotes))],
    ...truncation(reports.map((r) => r.truncated)),
  };
}
