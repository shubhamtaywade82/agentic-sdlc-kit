// plugins/sdlc-dashboard/src/snapshot/guard.ts
//
// Runtime check for a snapshot read from the kit's output. Dependency-free
// (the hooks module cannot import zod or the contracts package). Returns the
// path of the first violation, or null when the document is valid.

import { checkReviews } from './guard-reviews';
import { checkRunSections } from './guard-run';
import { at, eachItem, isObj, isStr, oneOf, optional, SECTION, type Check } from './guard-primitives';
import { SNAPSHOT_SCHEMA_VERSION, type DashboardSnapshot } from './types';

function checkRepository(v: unknown): Check {
  if (!isObj(v)) return 'repository';
  const nullStr = (x: unknown): boolean => x === null || isStr(x);
  return (
    at('repository.status', oneOf(v.status, SECTION)) ??
    at('repository.root', nullStr(v.root)) ??
    at('repository.branch', nullStr(v.branch)) ??
    at('repository.headSha', nullStr(v.headSha)) ??
    at('repository.reason', optional(v, 'reason', isStr))
  );
}

function checkRuns(v: unknown): Check {
  if (!isObj(v)) return 'runs';
  return (
    at('runs.status', oneOf(v.status, SECTION)) ??
    at('runs.reason', optional(v, 'reason', isStr)) ??
    eachItem('runs.items', v.items, Number.MAX_SAFE_INTEGER, (item, p) => (isObj(item) ? checkRunSections(item, p) : p))
  );
}

/** Returns the path of the first violation, or null when `value` is a valid v2 snapshot. */
export function firstSnapshotViolation(value: unknown): Check {
  if (!isObj(value)) return 'document';
  return (
    at('schemaVersion', value.schemaVersion === SNAPSHOT_SCHEMA_VERSION) ??
    at('generatedAt', isStr(value.generatedAt) && value.generatedAt.length > 0) ??
    checkRepository(value.repository) ??
    checkRuns(value.runs) ??
    checkReviews(value.reviews)
  );
}

export function isDashboardSnapshot(value: unknown): value is DashboardSnapshot {
  return firstSnapshotViolation(value) === null;
}
