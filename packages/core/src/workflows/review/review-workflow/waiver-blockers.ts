// What stops the kit from waiving a finding by itself (ADR-0062): a review check that failed, is missing or
// is stale. A blocking finding a tool reported is a failed check, not a judgement to set aside, and a
// blocking security finding stays the user's whoever reported it.

import type { ReviewRunState } from '@agentic-sdlc-kit/contracts';
import { computeReviewContentFingerprint } from '../content-fingerprint.js';
import { blockingScannerRuns } from './gate.js';
import { blockSeveritiesFor } from './support.js';

/** The only finding source that is an opinion rather than a check. Any other name counts as a check. */
const JUDGEMENT_TOOL = 'agent';
const SECURITY_CLASSES: ReadonlySet<string> = new Set(['security', 'authorization', 'authentication']);

async function staleness(projectRoot: string, state: ReviewRunState): Promise<string[]> {
  if (state.stage === 'collect' || state.stage === 'analyze') return ['the review has not completed analysis'];
  if (state.contentFingerprint === undefined) return ['the review recorded no content fingerprint'];
  const current = await computeReviewContentFingerprint(projectRoot, state.revision);
  if (!current.ok) return ['the reviewed content could not be checked'];
  return current.value === state.contentFingerprint ? [] : ['the content changed after the review'];
}

export async function waiverBlockers(
  projectRoot: string,
  state: ReviewRunState,
  findingId: string,
): Promise<string[]> {
  const blockers = await staleness(projectRoot, state);
  for (const run of blockingScannerRuns(state.scannerRuns)) {
    blockers.push(`required scanner ${run.scannerId} did not pass (${run.status})`);
  }
  if (state.ciEvidence?.checks.some((check) => check.status !== 'passed')) blockers.push('a CI check did not pass');
  const finding = state.findings.find((f) => f.id === findingId);
  if (finding === undefined || !(await blockSeveritiesFor(projectRoot)).includes(finding.severity)) return blockers;
  if (finding.tool !== JUDGEMENT_TOOL) blockers.push(`${finding.tool} reported a blocking ${finding.severity} finding`);
  if (SECURITY_CLASSES.has(finding.classification)) blockers.push(`it is a blocking security finding (${finding.severity})`);
  return blockers;
}
