// plugins/sdlc-dashboard/src/snapshot/guard-reviews.ts
//
// Shape checks for review runs. Review runs are not linked to a feature in
// their record, so they are checked as their own section.

import {
  SECTION, SEVERITIES, at, eachItem, isNonNegInt, isObj, isStr, oneOf, optional, type Check, type Obj,
} from './guard-primitives';

const STAGES = ['collect', 'analyze', 'resolve', 'verify', 'completed'];

function checkFinding(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.id`, isStr(v.id) && /^F-\d{3,}$/.test(v.id)) ??
    at(`${p}.severity`, oneOf(v.severity, SEVERITIES)) ??
    at(`${p}.axis`, oneOf(v.axis, ['standards', 'specification'])) ??
    at(`${p}.disposition`, oneOf(v.disposition, ['open', 'fixed-pending-verify', 'fixed', 'waived'])) ??
    at(`${p}.adjudication`, oneOf(v.adjudication, ['confirmed', 'hypothesis', 'rejected'])) ??
    at(`${p}.title`, isStr(v.title) && v.title.length > 0) ??
    at(`${p}.path`, isStr(v.path) && v.path.length > 0) ??
    at(`${p}.line`, v.line === null || (isNonNegInt(v.line) && (v.line as number) > 0))
  );
}

function checkSeverityCounts(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  for (const s of SEVERITIES) {
    if (!isNonNegInt(v[s])) return `${p}.${s}`;
  }
  return null;
}

function checkCounts(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.total`, isNonNegInt(v.total)) ??
    at(`${p}.confirmedOpen`, isNonNegInt(v.confirmedOpen)) ??
    at(`${p}.hypotheses`, isNonNegInt(v.hypotheses)) ??
    at(`${p}.waived`, isNonNegInt(v.waived)) ??
    at(`${p}.fixed`, isNonNegInt(v.fixed))
  );
}

function checkReviewRun(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.runId`, isStr(v.runId) && v.runId.length > 0) ??
    at(`${p}.stage`, oneOf(v.stage, STAGES)) ??
    at(`${p}.revision`, isStr(v.revision) && v.revision.length > 0) ??
    at(`${p}.baseRef`, isStr(v.baseRef) && v.baseRef.length > 0) ??
    at(`${p}.headRef`, isStr(v.headRef) && v.headRef.length > 0) ??
    checkCounts(v.counts, `${p}.counts`) ??
    checkSeverityCounts(v.confirmedOpenBySeverity, `${p}.confirmedOpenBySeverity`) ??
    eachItem(`${p}.findings`, v.findings, Number.MAX_SAFE_INTEGER, checkFinding)
  );
}

export function checkReviews(v: unknown): Check {
  if (!isObj(v)) return 'reviews';
  const body: Obj = v;
  return (
    at('reviews.status', oneOf(body.status, SECTION)) ??
    at('reviews.reason', optional(body, 'reason', isStr)) ??
    eachItem('reviews.items', body.items, Number.MAX_SAFE_INTEGER, checkReviewRun)
  );
}
