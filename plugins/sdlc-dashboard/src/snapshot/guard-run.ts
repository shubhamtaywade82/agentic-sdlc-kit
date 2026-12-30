// plugins/sdlc-dashboard/src/snapshot/guard-run.ts
//
// Shape checks for one feature run: tasks and their checks, the checkpoint,
// the journal, the event feed and the governance list.

import { RUN_EVENT_WINDOW } from './types';
import {
  ACTORS, FRESHNESS, GATES, PHASES, SECTION, TASK_PHASES, TASK_STATES,
  at, eachItem, isNonEmptyStrArray, isNonNegInt, isObj, isStr, isStrArray, nullable, oneOf, optional,
  type Check, type Obj,
} from './guard-primitives';

const ACTIONS = [
  'feature.start', 'agent.clarification-proposal', 'task.red', 'task.green', 'task.refactor', 'task.baseline', 'feature.verify', 'run.completed',
  'review.start', 'review.collect', 'review.analyze', 'review.resolve', 'review.verify',
  'human.clarification',
];
const WORKFLOW = ['pending', 'in_progress', 'blocked', 'completed', 'failed'];
const ANCHORS = ['match', 'absent', 'truncated'];

function checkExit(v: unknown, p: string): Check {
  if (v === null) return null;
  if (!isObj(v)) return p;
  if (v.kind === 'zero') return null;
  if (v.kind === 'nonzero') return at(`${p}.classification`, isStr(v.classification) && v.classification.length > 0);
  return `${p}.kind`;
}

function checkCheck(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.phase`, oneOf(v.phase, PHASES)) ??
    at(`${p}.status`, oneOf(v.status, ['passed', 'failed'])) ??
    at(`${p}.gate`, oneOf(v.gate, GATES)) ??
    at(`${p}.verdict`, v.verdict === null || oneOf(v.verdict, ['PASS', 'FAIL'])) ??
    at(`${p}.command`, v.command === null || isNonEmptyStrArray(v.command)) ??
    at(`${p}.exit`, checkExit(v.exit, `${p}.exit`) === null) ??
    at(`${p}.reason`, nullable(isStr)(v.reason)) ??
    at(`${p}.timestamp`, isStr(v.timestamp) && v.timestamp.length > 0) ??
    at(`${p}.freshness`, oneOf(v.freshness, FRESHNESS)) ??
    at(`${p}.headSha`, nullable(isStr)(v.headSha)) ??
    at(`${p}.diffFingerprint`, nullable(isStr)(v.diffFingerprint)) ??
    at(`${p}.evidenceRef`, nullable(isStr)(v.evidenceRef))
  );
}

function checkTask(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.id`, isStr(v.id) && v.id.length > 0) ??
    at(`${p}.description`, nullable(isStr)(v.description)) ??
    at(`${p}.dependencies`, v.dependencies === null || isStrArray(v.dependencies)) ??
    at(`${p}.blockedBy`, isStrArray(v.blockedBy)) ??
    at(`${p}.state`, oneOf(v.state, TASK_STATES)) ??
    at(`${p}.phase`, v.phase === null || oneOf(v.phase, TASK_PHASES)) ??
    at(`${p}.reason`, nullable(isStr)(v.reason)) ??
    at(`${p}.active`, typeof v.active === 'boolean') ??
    eachItem(`${p}.checks`, v.checks, Number.MAX_SAFE_INTEGER, checkCheck)
  );
}

function checkTasks(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.status`, oneOf(v.status, SECTION)) ??
    at(`${p}.reason`, optional(v, 'reason', isStr)) ??
    (v.counts === null ? null : checkCounts(v.counts, `${p}.counts`)) ??
    eachItem(`${p}.items`, v.items, Number.MAX_SAFE_INTEGER, checkTask)
  );
}

function checkCounts(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.total`, nullable(isNonNegInt)(v.total)) ??
    at(`${p}.completed`, isNonNegInt(v.completed)) ??
    at(`${p}.running`, isNonNegInt(v.running)) ??
    at(`${p}.pending`, nullable(isNonNegInt)(v.pending))
  );
}

function checkCheckpoint(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.status`, oneOf(v.status, SECTION)) ??
    at(`${p}.reason`, optional(v, 'reason', isStr)) ??
    at(`${p}.savedAt`, nullable(isStr)(v.savedAt)) ??
    at(`${p}.inSync`, v.inSync === null || typeof v.inSync === 'boolean')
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

function checkEvent(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.seq`, isNonNegInt(v.seq)) ??
    at(`${p}.ts`, isStr(v.ts) && v.ts.length > 0) ??
    at(`${p}.kind`, isStr(v.kind) && v.kind.length > 0) ??
    at(`${p}.actorKind`, oneOf(v.actorKind, ACTORS)) ??
    at(`${p}.taskId`, nullable(isStr)(v.taskId)) ??
    at(`${p}.hash`, isStr(v.hash) && v.hash.length > 0) ??
    (Object.keys(v).length === 6 ? null : `${p} (unexpected fields)`)
  );
}

/** Events and governance share one shape and one bound. */
function checkEventList(v: unknown, p: string): Check {
  if (!isObj(v)) return p;
  return (
    at(`${p}.status`, oneOf(v.status, SECTION)) ??
    at(`${p}.reason`, optional(v, 'reason', isStr)) ??
    eachItem(`${p}.items`, v.items, RUN_EVENT_WINDOW, checkEvent)
  );
}

export function checkRunSections(v: Obj, p: string): Check {
  return (
    at(`${p}.featureId`, isStr(v.featureId) && v.featureId.length > 0) ??
    at(`${p}.status`, oneOf(v.status, WORKFLOW)) ??
    at(`${p}.requiredAction`, oneOf(v.requiredAction, ACTIONS)) ??
    at(`${p}.taskId`, optional(v, 'taskId', isStr)) ??
    at(`${p}.phase`, optional(v, 'phase', (x) => oneOf(x, PHASES))) ??
    at(`${p}.nextInvocation`, isStr(v.nextInvocation) && v.nextInvocation.length > 0) ??
    at(`${p}.blockingQuestions`, isStrArray(v.blockingQuestions)) ??
    checkTasks(v.tasks, `${p}.tasks`) ??
    checkCheckpoint(v.checkpoint, `${p}.checkpoint`) ??
    checkJournal(v.journal, `${p}.journal`) ??
    checkEventList(v.events, `${p}.events`) ??
    checkEventList(v.governance, `${p}.governance`)
  );
}
