// plugins/sdlc-dashboard/src/snapshot/guard.ts
//
// Runtime check for a snapshot read from the kit's output. Dependency-free
// (the hooks module cannot import zod or the contracts package). Returns the
// path of the first violation, or null when the document is valid.

import { SNAPSHOT_SCHEMA_VERSION, type DashboardSnapshot } from './types';

type Check = string | null;

const SECTION = ['ok', 'partial', 'unavailable'];
const WORKFLOW = ['pending', 'in_progress', 'blocked', 'completed', 'failed'];
const ACTIONS = [
  'feature.start', 'task.red', 'task.green', 'task.refactor', 'feature.verify', 'run.completed',
  'review.start', 'review.collect', 'review.analyze', 'review.resolve', 'review.verify',
];
const PHASES = ['red', 'green', 'refactor'];
const ANCHORS = ['match', 'absent', 'truncated'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNonNegInt = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const oneOf = (v: unknown, options: readonly string[]): boolean => isStr(v) && options.includes(v);
const optional = (o: Obj, key: string, ok: (v: unknown) => boolean): boolean => o[key] === undefined || ok(o[key]);
const nullable = (ok: (v: unknown) => boolean) => (v: unknown): boolean => v === null || ok(v);

function at(path: string, valid: boolean): Check {
  return valid ? null : path;
}

function checkRepository(v: unknown): Check {
  if (!isObj(v)) return 'repository';
  const nullStr = nullable(isStr);
  return (
    at('repository.status', oneOf(v.status, SECTION)) ??
    at('repository.root', nullStr(v.root)) ??
    at('repository.branch', nullStr(v.branch)) ??
    at('repository.headSha', nullStr(v.headSha)) ??
    at('repository.reason', optional(v, 'reason', isStr))
  );
}

function checkCounts(v: unknown, p: string): Check {
  if (v === null) return null;
  if (!isObj(v)) return `${p}.counts`;
  return (
    at(`${p}.counts.total`, nullable(isNonNegInt)(v.total)) ??
    at(`${p}.counts.completed`, isNonNegInt(v.completed)) ??
    at(`${p}.counts.running`, isNonNegInt(v.running)) ??
    at(`${p}.counts.pending`, nullable(isNonNegInt)(v.pending))
  );
}

function checkTasks(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.status`, oneOf(v.status, SECTION)) ??
    at(`${p}.reason`, optional(v, 'reason', isStr)) ??
    checkCounts(v.counts, p)
  );
}

function checkJournal(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.status`, oneOf(v.status, SECTION)) ??
    at(`${p}.reason`, optional(v, 'reason', isStr)) ??
    at(`${p}.eventCount`, nullable(isNonNegInt)(v.eventCount)) ??
    at(`${p}.anchor`, v.anchor === null || oneOf(v.anchor, ANCHORS)) ??
    at(`${p}.lastEventKind`, nullable(isStr)(v.lastEventKind)) ??
    at(`${p}.lastEventAt`, nullable(isStr)(v.lastEventAt))
  );
}

function checkRun(v: unknown, index: number): Check {
  const p = `runs.items[${index}]`;
  if (!isObj(v)) return p;
  return (
    at(`${p}.featureId`, isStr(v.featureId) && v.featureId.length > 0) ??
    at(`${p}.status`, oneOf(v.status, WORKFLOW)) ??
    at(`${p}.requiredAction`, oneOf(v.requiredAction, ACTIONS)) ??
    at(`${p}.taskId`, optional(v, 'taskId', isStr)) ??
    at(`${p}.phase`, optional(v, 'phase', (x) => oneOf(x, PHASES))) ??
    at(`${p}.nextInvocation`, isStr(v.nextInvocation) && v.nextInvocation.length > 0) ??
    at(`${p}.blockingQuestions`, Array.isArray(v.blockingQuestions) && v.blockingQuestions.every(isStr)) ??
    checkTasks(v.tasks, `${p}.tasks`) ??
    checkJournal(v.journal, `${p}.journal`)
  );
}

function checkRuns(v: unknown): Check {
  if (!isObj(v)) return 'runs';
  if (!oneOf(v.status, SECTION)) return 'runs.status';
  if (!optional(v, 'reason', isStr)) return 'runs.reason';
  if (!Array.isArray(v.items)) return 'runs.items';
  for (let i = 0; i < v.items.length; i++) {
    const bad = checkRun(v.items[i], i);
    if (bad !== null) return bad;
  }
  return null;
}

/** Returns the path of the first violation, or null when `value` is a valid v1 snapshot. */
export function firstSnapshotViolation(value: unknown): Check {
  if (!isObj(value)) return 'document';
  return (
    at('schemaVersion', value.schemaVersion === SNAPSHOT_SCHEMA_VERSION) ??
    at('generatedAt', isStr(value.generatedAt) && value.generatedAt.length > 0) ??
    checkRepository(value.repository) ??
    checkRuns(value.runs)
  );
}

export function isDashboardSnapshot(value: unknown): value is DashboardSnapshot {
  return firstSnapshotViolation(value) === null;
}
