// packages/core/src/planning/criteria-lock.ts
//
// Acceptance-criteria hash lock: read, write, enforce, and re-lock with a
// human decision (PORT-1 of the cursor-kit synthesis; ADR-0033).
//
// The lock is a committed `docs/plans/<featureId>/criteria-lock.json`
// written once at `kit feature <id> start` (grooming): one entry per
// task, SHA-256 over the canonical serialization of that task's
// acceptanceCriteria, plus a lockHash covering the whole entry set.
//
// Enforcement (`enforceCriteriaLock`) runs at every TDD phase, at
// strength, at finalize, and in `kit validate-plan`; it refuses when:
//   - the lock no longer exists although the journal recorded one
//     (deleted mid-run),
//   - the lock's own lockHash does not match its entries (edited file),
//   - the plan drifted from the lock (criteria changed, tasks added or
//     removed),
//   - the lock's hash is not the one the journal last recorded
//     (rewritten without a human `kit accept-changes` decision).
//
// Re-locking is a HUMAN decision: `acceptCriteriaChanges` refuses any
// agent-declared actor, renders the criteria diff for the human, writes
// the new lock, and only returns ok after the journal durably recorded
// the acceptance (`criteria.accepted`) — the enforcement cross-check
// would otherwise refuse the very lock that was just accepted.
//
// Honest limits (ADR-0033 §limits): the hashes are unkeyed, so an
// attacker with file write access could recompute them — but a coherent
// rewrite must also re-chain the journal and its persisted tail anchor
// (the same defense-in-depth stack as WF-01), and `kit journal
// --verify` exposes the splice. Runs started before this mechanism
// (no lock, no journal anchor for one) load unchanged — legacy
// tolerance, never silent: the ADR names the condition.

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  CriteriaLockSchema,
  Errors,
  type CriteriaDrift,
  type CriteriaLock,
  type CriteriaLockEntry,
  type ImplementationPlan,
  type JournalActor,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { appendJournalEvent, canonicalize, readJournal } from '../workflows/journal.js';
import { validateFeatureId } from '../workflows/tdd-run-store.js';
import { loadPlan } from './parser.js';

const LOCK_FILENAME = 'criteria-lock.json';

/** SHA-256 over the canonical serialization of one task's criteria array. */
export function criteriaHashOf(criteria: readonly string[]): string {
  return createHash('sha256').update(canonicalize([...criteria]), 'utf8').digest('hex');
}

/** SHA-256 over the canonical serialization of {featureId, entries}. */
export function lockHashOf(
  featureId: string,
  entries: readonly CriteriaLockEntry[],
): string {
  return createHash('sha256').update(canonicalize({ featureId, entries }), 'utf8').digest('hex');
}

export function criteriaLockPath(projectRoot: string, featureId: string): string {
  return path.join(projectRoot, 'docs', 'plans', featureId, LOCK_FILENAME);
}

/** The lock beside a plan directory (validate-plan may target arbitrary paths). */
export function criteriaLockPathInDir(planDir: string): string {
  return path.join(planDir, LOCK_FILENAME);
}

/**
 * Build a lock covering every task of the plan. The entry order is the
 * plan's task order — the lock covers the gate SET, and a plan whose
 * tasks are reordered is a plan that changed.
 */
export function buildCriteriaLock(
  featureId: string,
  plan: ImplementationPlan,
  lockedBy: JournalActor,
  lockedAt = new Date().toISOString(),
): CriteriaLock {
  const entries = plan.tasks.map((t) => ({
    taskId: t.id,
    criteria: [...t.acceptanceCriteria],
    criteriaHash: criteriaHashOf(t.acceptanceCriteria),
  }));
  return {
    schemaVersion: 1,
    featureId,
    lockedAt,
    lockedBy,
    entries,
    lockHash: lockHashOf(featureId, entries),
  };
}

/** Read the lock; `null` when absent. Malformed files fail closed. */
async function readLockFile(
  file: string,
): Promise<Result<CriteriaLock | null>> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, value: null };
    return {
      ok: false,
      error: Errors.planInvalid(`Failed to read criteria lock at ${file}: ${(err as Error).message}`),
    };
  }
  let candidate: unknown;
  try {
    candidate = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      error: Errors.planInvalid(`Malformed criteria lock at ${file}: ${(err as Error).message}`),
    };
  }
  const parsed = CriteriaLockSchema.safeParse(candidate);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    return {
      ok: false,
      error: Errors.planInvalid(`Invalid criteria lock at ${file}: ${detail}`),
    };
  }
  return { ok: true, value: parsed.data };
}

export async function readCriteriaLock(
  projectRoot: string,
  featureId: string,
): Promise<Result<CriteriaLock | null>> {
  return readLockFile(criteriaLockPath(projectRoot, featureId));
}

/** Atomic write (tmp file + rename), like all kit state and plan artifacts. */
export async function writeCriteriaLock(
  projectRoot: string,
  lock: CriteriaLock,
): Promise<Result<true>> {
  const target = criteriaLockPath(projectRoot, lock.featureId);
  try {
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(lock, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, target);
    return { ok: true, value: true };
  } catch (err) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Failed to write criteria lock at ${target}: ${(err as Error).message}`,
      ),
    };
  }
}

/**
 * Drift between a lock and the current plan. Pure — callers decide what
 * to do with the list. Empty when the plan still matches its lock.
 */
export function driftBetween(lock: CriteriaLock, plan: ImplementationPlan): CriteriaDrift[] {
  const drift: CriteriaDrift[] = [];
  const locked = new Map(lock.entries.map((e) => [e.taskId, e] as const));
  const planned = new Set(plan.tasks.map((t) => t.id));

  for (const entry of lock.entries) {
    if (!planned.has(entry.taskId)) {
      drift.push({ taskId: entry.taskId, kind: 'task-removed' });
    }
  }
  for (const task of plan.tasks) {
    const entry = locked.get(task.id);
    if (entry === undefined) {
      drift.push({ taskId: task.id, kind: 'task-added' });
      continue;
    }
    if (entry.criteriaHash !== criteriaHashOf(task.acceptanceCriteria)) {
      drift.push({ taskId: task.id, kind: 'criteria-changed' });
    }
  }
  return drift;
}

/** One human-readable line per drift, for refusal and preview output. */
export function describeCriteriaDrift(d: CriteriaDrift): string {
  switch (d.kind) {
    case 'criteria-changed':
      return `${d.taskId}: acceptance criteria changed since the run locked them`;
    case 'task-added':
      return `${d.taskId}: task added after the run's gate set was locked`;
    case 'task-removed':
      return `${d.taskId}: locked task removed from the plan`;
  }
}

/**
 * Line-rendered criteria diff for a task (human preview; never journaled —
 * payloads stay bounded). `- ` marks criteria that left, `+ ` criteria
 * that arrived.
 */
export function criteriaDiffLines(
  taskId: string,
  oldCriteria: readonly string[],
  newCriteria: readonly string[],
): string[] {
  const lines = [`${taskId}:`];
  for (const c of oldCriteria) if (!newCriteria.includes(c)) lines.push(`  - ${c}`);
  for (const c of newCriteria) if (!oldCriteria.includes(c)) lines.push(`  + ${c}`);
  if (lines.length === 1) lines.push('  (order changed)');
  return lines;
}

/**
 * Full drift report for a human: one line per drift kind, plus the
 * criteria diff for every `criteria-changed` task.
 */
export function criteriaDriftReport(lock: CriteriaLock, plan: ImplementationPlan): string[] {
  const lines: string[] = [];
  for (const d of driftBetween(lock, plan)) {
    lines.push(`  ${describeCriteriaDrift(d)}`);
    if (d.kind === 'criteria-changed') {
      const entry = lock.entries.find((e) => e.taskId === d.taskId);
      const task = plan.tasks.find((t) => t.id === d.taskId);
      if (entry && task) {
        lines.push(...criteriaDiffLines(`    ${d.taskId}`, entry.criteria, task.acceptanceCriteria));
      }
    }
  }
  return lines;
}

/** The last criteria hash the journal recorded, when it recorded any. */
async function lastJournaledLockHash(
  projectRoot: string,
  featureId: string,
): Promise<string | undefined> {
  const journalRes = await readJournal(projectRoot, featureId);
  if (!journalRes.ok) {
    // Observability, never authority: an unreadable journal downgrades
    // the cross-check (documented in ADR-0033), exactly like the
    // journal-failure tolerance elsewhere in the workflow.
    return undefined;
  }
  let last: string | undefined;
  for (const event of journalRes.value) {
    if (event.kind !== 'criteria.locked' && event.kind !== 'criteria.accepted') continue;
    const candidate = event.payload['lockHash'];
    if (typeof candidate === 'string' && candidate.length > 0) last = candidate;
  }
  return last;
}

export interface CriteriaLockCheck {
  /** `locked` when a readable lock exists; `unlocked` for absent (legacy or pre-start). */
  readonly status: 'locked' | 'unlocked';
  readonly lock: CriteriaLock | null;
  readonly drift: readonly CriteriaDrift[];
}

function rewrittenWithoutAcceptance(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria lock for ${featureId} carries a hash the journal never ` +
        `recorded — the lock was rewritten without a human acceptance decision. ` +
        `Re-lock deliberately: \`kit accept-changes ${featureId}\` (human-only).`,
    ),
  };
}

function inconsistentLock(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria lock for ${featureId} is internally inconsistent — the lock's ` +
        `hash does not cover its entries, so the lock file was edited after it was ` +
        `written. Restore it or re-lock deliberately: \`kit accept-changes ${featureId}\` ` +
        `(human-only).`,
    ),
  };
}

function driftRefused(featureId: string, drift: readonly CriteriaDrift[]): Result<never> {
  const lines = drift.map((d) => `  - ${describeCriteriaDrift(d)}`);
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria drift refused for ${featureId}: the plan no longer matches ` +
        `the criteria locked when the run started.\n${lines.join('\n')}\n` +
        `Phase evidence may only be recorded against locked criteria. If this change ` +
        `is deliberate, a human accepts it: \`kit accept-changes ${featureId}\` (or ` +
        `\`kit accept-changes ${featureId} --preview\` to see the diff first).`,
    ),
  };
}

/** Grooming variant: no run is necessarily live — the lock is the residue of a previous one. */
function driftRefusedAtGrooming(
  featureId: string,
  drift: readonly CriteriaDrift[],
): Result<never> {
  const lines = drift.map((d) => `  - ${describeCriteriaDrift(d)}`);
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance criteria drift refused for ${featureId}: a previous run locked ` +
        `this plan's criteria and the plan changed since.\n${lines.join('\n')}\n` +
        `A human accepts deliberate changes: \`kit accept-changes ${featureId}\` (or ` +
        `\`kit accept-changes ${featureId} --preview\` to see the diff first).`,
    ),
  };
}

/**
 * The full gate: fail closed on every way a lock and a plan can
 * disagree, tolerate only the documented legacy case (no lock, no
 * journal anchor for one). Called at each TDD phase, at strength, at
 * finalize, and by `kit validate-plan`.
 */
export async function enforceCriteriaLock(
  projectRoot: string,
  featureId: string,
  plan: ImplementationPlan,
): Promise<Result<CriteriaLockCheck>> {
  const read = await readCriteriaLock(projectRoot, featureId);
  if (!read.ok) return read;
  const journaledHash = await lastJournaledLockHash(projectRoot, featureId);

  if (read.value === null) {
    if (journaledHash !== undefined) {
      return {
        ok: false,
        error: Errors.verificationFailed(
          `Acceptance criteria lock is missing for ${featureId} although the journal ` +
            `recorded one — a lock deleted mid-run is a plan that changed behind the ` +
            `run's back. Restore the lock file or re-lock deliberately: ` +
            `\`kit accept-changes ${featureId}\` (human-only).`,
        ),
      };
    }
    // Legacy: this feature was started before criteria locking existed
    // (or the plan was never started). Nothing was ever locked; there is
    // nothing to enforce — a new run locks at `start`.
    return { ok: true, value: { status: 'unlocked', lock: null, drift: [] } };
  }

  const lock = read.value;
  if (lockHashOf(lock.featureId, lock.entries) !== lock.lockHash) {
    return inconsistentLock(featureId);
  }

  const drift = driftBetween(lock, plan);
  if (drift.length > 0) return driftRefused(featureId, drift);

  if (journaledHash !== undefined && journaledHash !== lock.lockHash) {
    return rewrittenWithoutAcceptance(featureId);
  }

  return { ok: true, value: { status: 'locked', lock, drift: [] } };
}

/**
 * Same gate as `enforceCriteriaLock`, but beside a plan directory —
 * for `kit validate-plan`, which may target a path other than
 * `<root>/docs/plans/<featureId>`. Accepts the plan DIRECTORY or the
 * plan FILE (the lock sits beside the plan either way).
 * `unlocked` when no lock sits beside the plan (nothing to verify,
 * never an error).
 */
export async function checkPlanDirCriteriaLock(
  planDirOrFile: string,
  plan: ImplementationPlan,
): Promise<Result<CriteriaLockCheck>> {
  let planDir = planDirOrFile;
  try {
    const stat = await fs.stat(planDirOrFile);
    if (!stat.isDirectory()) planDir = path.dirname(planDirOrFile);
  } catch {
    // A path that does not exist has no lock beside it; loadPlan is the
    // authority for missing plans.
  }
  const read = await readLockFile(criteriaLockPathInDir(planDir));
  if (!read.ok) return read;
  if (read.value === null) {
    return { ok: true, value: { status: 'unlocked', lock: null, drift: [] } };
  }
  const lock = read.value;
  if (lockHashOf(lock.featureId, lock.entries) !== lock.lockHash) {
    return inconsistentLock(plan.featureId);
  }
  const drift = driftBetween(lock, plan);
  if (drift.length > 0) return driftRefused(plan.featureId, drift);
  return { ok: true, value: { status: 'locked', lock, drift: [] } };
}

/**
 * Grooming: create the lock when none exists (idempotent), or hand back
 * the existing one — refusing first if the plan drifted from it, so a
 * deleted run state cannot launder a mid-flight criteria edit through a
 * fresh `start`. A lock the journal never recorded also refuses here:
 * `start` is not `accept-changes`, and an unjournaled lock is exactly
 * the rewrite that only a human may perform.
 */
export async function ensureCriteriaLock(
  projectRoot: string,
  featureId: string,
  plan: ImplementationPlan,
  actor: JournalActor,
): Promise<Result<{ lock: CriteriaLock; created: boolean }>> {
  const read = await readCriteriaLock(projectRoot, featureId);
  if (!read.ok) return read;
  if (read.value !== null) {
    const lock = read.value;
    if (lockHashOf(lock.featureId, lock.entries) !== lock.lockHash) {
      return inconsistentLock(featureId);
    }
    const drift = driftBetween(lock, plan);
    if (drift.length > 0) return driftRefusedAtGrooming(featureId, drift);
    const journaledHash = await lastJournaledLockHash(projectRoot, featureId);
    if (journaledHash !== undefined && journaledHash !== lock.lockHash) {
      return rewrittenWithoutAcceptance(featureId);
    }
    return { ok: true, value: { lock, created: false } };
  }
  const lock = buildCriteriaLock(featureId, plan, actor);
  const written = await writeCriteriaLock(projectRoot, lock);
  if (!written.ok) return written;
  return { ok: true, value: { lock, created: true } };
}

export interface AcceptCriteriaOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  /** The DECLARED actor (ADR-0021); anything other than human refuses. */
  readonly actor: JournalActor;
  /** Render the diff and verify preconditions without re-locking. */
  readonly preview?: boolean;
}

export interface AcceptCriteriaReport {
  readonly featureId: string;
  /** The drift being accepted (empty when the lock already matches). */
  readonly drift: readonly CriteriaDrift[];
  /** Human-readable drift + criteria diff lines, ready to print. */
  readonly report: readonly string[];
  /** Hash of the lock being replaced; null when none could be read. */
  readonly previousLockHash: string | null;
  /** Hash of the lock written by this acceptance; null in preview mode. */
  readonly lockHash: string | null;
  readonly preview: boolean;
  /** True when nothing needed to change (no drift, anchor consistent). */
  readonly noOp: boolean;
  /** Repair note when only the journal anchor was missing (no re-lock). */
  readonly anchorRepaired: boolean;
}

/**
 * The human decision behind a criteria change (PORT-1): re-lock the
 * plan's acceptance criteria after drift, and journal
 * `criteria.accepted` so the enforcement cross-check recognizes the new
 * lock. Human-only by design — an agent that could re-define "done"
 * could make its own evidence meaningless.
 *
 * Repair path: when the lock already matches the plan but the journal
 * never recorded its hash (e.g. a previous acceptance journaled
 * unreliably), the acceptance only appends the missing anchor event
 * — same lock, no rewrite.
 */
export async function acceptCriteriaChanges(
  opts: AcceptCriteriaOptions,
): Promise<Result<AcceptCriteriaReport>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;

  if (opts.actor.kind !== 'human') {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `kit accept-changes ${opts.featureId} is a human-only decision (ADR-0033): ` +
          `re-defining a run's acceptance criteria is exactly the authority the kit ` +
          `withholds from agents, because evidence recorded against criteria the ` +
          `agent itself wrote proves nothing. Run it from a human terminal ` +
          `(without --host or KIT_HOST set).`,
      ),
    };
  }

  const planDir = path.join(opts.projectRoot, 'docs', 'plans', opts.featureId);
  const planRes = await loadPlan(planDir);
  if (!planRes.ok) return planRes;
  const plan = planRes.value.plan;
  if (plan.featureId !== opts.featureId) {
    return {
      ok: false,
      error: Errors.planInvalid(
        `Plan featureId '${plan.featureId}' does not match requested feature ` +
          `'${opts.featureId}' (loaded from ${planDir}).`,
      ),
    };
  }

  const read = await readCriteriaLock(opts.projectRoot, opts.featureId);
  if (!read.ok) return read;

  // No lock at all: grooming owns the initial lock (`kit feature start`);
  // there is nothing for a human to accept.
  if (read.value === null) {
    return {
      ok: false,
      error: Errors.contractInvalid(
        `Nothing to accept for ${opts.featureId}: no criteria lock exists. ` +
          `Criteria are locked when the run starts: \`kit feature ${opts.featureId} start\`.`,
      ),
    };
  }

  const existing = read.value;
  const journaledHash = await lastJournaledLockHash(opts.projectRoot, opts.featureId);
  const drift = driftBetween(existing, plan);
  const report = criteriaDriftReport(existing, plan);

  // Consistent lock, journal anchor already recorded: nothing to do.
  if (drift.length === 0 && journaledHash === existing.lockHash) {
    return {
      ok: true,
      value: {
        featureId: opts.featureId,
        drift,
        report,
        previousLockHash: existing.lockHash,
        lockHash: existing.lockHash,
        preview: opts.preview ?? false,
        noOp: true,
        anchorRepaired: false,
      },
    };
  }

  if (opts.preview) {
    const wouldLock = buildCriteriaLock(opts.featureId, plan, { kind: 'human' });
    return {
      ok: true,
      value: {
        featureId: opts.featureId,
        drift,
        report,
        previousLockHash: existing.lockHash,
        lockHash: wouldLock.lockHash,
        preview: true,
        noOp: false,
        anchorRepaired: false,
      },
    };
  }

  // Repair path: the lock already matches the plan; only the journal
  // anchor is missing (start journaled unreliably, or a pre-locking
  // run adopting this mechanism). Same lock, anchor appended.
  if (drift.length === 0) {
    const appended = await appendJournalEvent(opts.projectRoot, {
      featureId: opts.featureId,
      kind: 'criteria.accepted',
      actor: opts.actor,
      payload: {
        previousLockHash: null,
        lockHash: existing.lockHash,
        drift: [],
        repaired: true,
      },
    });
    if (!appended.ok) return appended;
    const readBack = await lastJournaledLockHash(opts.projectRoot, opts.featureId);
    if (readBack !== existing.lockHash) {
      return {
        ok: false,
        error: Errors.verificationFailed(
          `Journal anchor for ${opts.featureId} did not persist — the acceptance ` +
            `would not be recognized by the phase gates. Re-run ` +
            `\`kit accept-changes ${opts.featureId}\` and inspect the journal file ` +
            `(\`kit journal ${opts.featureId} --verify\`).`,
        ),
      };
    }
    return {
      ok: true,
      value: {
        featureId: opts.featureId,
        drift,
        report,
        previousLockHash: existing.lockHash,
        lockHash: existing.lockHash,
        preview: false,
        noOp: false,
        anchorRepaired: true,
      },
    };
  }

  // Full acceptance: new lock over the current plan, then journal, then
  // verify the journal durably recorded it — the enforcement cross-check
  // would otherwise refuse the lock this acceptance just wrote.
  const newLock = buildCriteriaLock(opts.featureId, plan, { kind: 'human' });
  const written = await writeCriteriaLock(opts.projectRoot, newLock);
  if (!written.ok) return written;

  const appended = await appendJournalEvent(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'criteria.accepted',
    actor: opts.actor,
    payload: {
      previousLockHash: existing.lockHash,
      lockHash: newLock.lockHash,
      drift: drift.map((d) => ({ taskId: d.taskId, kind: d.kind })),
    },
  });
  if (!appended.ok) return appended;
  const readBack = await lastJournaledLockHash(opts.projectRoot, opts.featureId);
  if (readBack !== newLock.lockHash) {
    return {
      ok: false,
      error: Errors.verificationFailed(
        `The criteria lock for ${opts.featureId} was rewritten but the journal did ` +
          `not durably record the acceptance — the phase gates would refuse this ` +
          `lock as a rewrite without acceptance. Re-run \`kit accept-changes ` +
          `${opts.featureId}\` and inspect the journal file ` +
          `(\`kit journal ${opts.featureId} --verify\`).`,
      ),
    };
  }

  return {
    ok: true,
    value: {
      featureId: opts.featureId,
      drift,
      report,
      previousLockHash: existing.lockHash,
      lockHash: newLock.lockHash,
      preview: false,
      noOp: false,
      anchorRepaired: false,
    },
  };
}
