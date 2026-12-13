// packages/core/src/planning/control-pins.ts
//
// Control-artifact pins (B-01). The plan directory, the spec directory and the project profile are
// digested when a run starts, the digests are journaled as `control.pinned`, and every TDD phase,
// strength and finalize gate recomputes them. A change refuses until a human accepts it with
// `kit accept-changes` (journaled as `control.accepted`). What is digested is defined in
// control-digests.ts; this module owns the journal baseline and the decisions that read it.
//
// Why the whole plan and not only its criteria: the phase gate runs the task's own verification
// command from the plan. A plan edit that swaps that command for a no-op changes the evidence without
// touching a single acceptance criterion, and the criteria lock does not see it.
//
// The baseline is the journal, not a sidecar file, so there is one authority and it is hash-chained
// (WF-01). Fail closed: a journal that cannot be read, an artifact that cannot be read (a symbolic
// link included), a malformed pin record, and a started run with no pin are all refusals. None of
// them is tolerated silently.
//
// Honest limits: the digests are unkeyed. Someone who can rewrite the journal and its anchor together
// can re-pin, the same limit as ADR-0033. In front of direct agent edits stand the sdlc-guard write
// rule and these gates; the journal anchor and `kit journal --verify` expose a splice.

import { promises as fs } from 'node:fs';
import { Errors, type JournalActor, type Result } from '@agentic-sdlc-kit/contracts';
import {
  CONTROL_ARTIFACTS,
  currentControlDigests,
  driftedArtifacts,
  type ControlArtifact,
  type ControlDigests,
} from './control-digests.js';
import { appendJournalEvent, journalPath, readJournal } from '../workflows/journal.js';
import { validateFeatureId } from '../workflows/tdd-run-store.js';

const PIN_KINDS: ReadonlySet<string> = new Set(['control.pinned', 'control.accepted']);

function refusal(message: string): Result<never> {
  return { ok: false, error: Errors.verificationFailed(message) };
}

function sameDigests(a: ControlDigests | undefined, b: ControlDigests): boolean {
  return a !== undefined && driftedArtifacts(a, b).length === 0;
}

interface Baseline {
  /** A `workflow.started` record exists: a run has begun for this feature. */
  readonly started: boolean;
  /** The last pin the journal recorded, or undefined when none exists. */
  readonly pins: ControlDigests | undefined;
}

function digestsFrom(payload: Record<string, unknown>): ControlDigests | undefined {
  const candidate = payload['digests'];
  if (typeof candidate !== 'object' || candidate === null) return undefined;
  const { plan, spec, profile } = candidate as Record<string, unknown>;
  if (typeof plan !== 'string' || typeof spec !== 'string' || typeof profile !== 'string') {
    return undefined;
  }
  return { plan, spec, profile };
}

/**
 * The journal's view of the pins. A journal that does not exist means nothing has started. A journal
 * that exists but cannot be read is an error, never "nothing started": the baseline is then unknown.
 */
async function readBaseline(projectRoot: string, featureId: string): Promise<Result<Baseline>> {
  const exists = await fs.access(journalPath(projectRoot, featureId)).then(() => true, () => false);
  if (!exists) return { ok: true, value: { started: false, pins: undefined } };
  const journal = await readJournal(projectRoot, featureId);
  if (!journal.ok) return journal;
  let started = false;
  let pins: ControlDigests | undefined;
  for (const event of journal.value) {
    if (event.kind === 'workflow.started') started = true;
    if (!PIN_KINDS.has(event.kind)) continue;
    const digests = digestsFrom(event.payload);
    if (digests === undefined) {
      return refusal(`Journal ${featureId} carries a malformed ${event.kind} record (no digests).`);
    }
    pins = digests;
  }
  return { ok: true, value: { started, pins } };
}

function unpinnedRun(featureId: string): Result<never> {
  return refusal(
    `Control artifacts for ${featureId} were never pinned, but its run has started. A run from ` +
      `before control pinning is not trusted silently: a human accepts the current plan, spec and ` +
      `profile with \`kit accept-changes ${featureId}\` (human-only).`,
  );
}

function driftRefused(featureId: string, changed: readonly ControlArtifact[]): Result<never> {
  return refusal(
    `Control artifacts changed for ${featureId} since the run pinned them: ${changed.join(', ')}. ` +
      `The plan, spec and profile are what the gates read, so a change refuses until a human ` +
      `accepts it: \`kit accept-changes ${featureId}\` (or \`--preview\` to see it first).`,
  );
}

/**
 * The phase gate: recompute the pins and refuse on any drift. A feature with no run and no pin has
 * nothing to enforce. A run with no pin refuses.
 */
export async function enforceControlPins(
  projectRoot: string,
  featureId: string,
): Promise<Result<true>> {
  const baseline = await readBaseline(projectRoot, featureId);
  if (!baseline.ok) return baseline;
  const { pins, started } = baseline.value;
  if (pins === undefined) {
    return started ? unpinnedRun(featureId) : { ok: true, value: true };
  }
  const current = await currentControlDigests(projectRoot, featureId);
  if (!current.ok) return current;
  const changed = driftedArtifacts(pins, current.value);
  if (changed.length > 0) return driftRefused(featureId, changed);
  return { ok: true, value: true };
}

/**
 * Start: pin the artifacts the first time, journal the pin, and otherwise hold the existing pin to
 * account. A started run with no pin refuses, so a deleted pin cannot be re-created over edited files.
 */
export async function ensureControlPins(
  projectRoot: string,
  featureId: string,
  actor: JournalActor,
): Promise<Result<{ created: boolean }>> {
  const baseline = await readBaseline(projectRoot, featureId);
  if (!baseline.ok) return baseline;
  if (baseline.value.pins !== undefined) {
    const enforced = await enforceControlPins(projectRoot, featureId);
    if (!enforced.ok) return enforced;
    return { ok: true, value: { created: false } };
  }
  if (baseline.value.started) return unpinnedRun(featureId);
  const current = await currentControlDigests(projectRoot, featureId);
  if (!current.ok) return current;
  const appended = await appendJournalEvent(projectRoot, {
    featureId,
    kind: 'control.pinned',
    actor,
    payload: { digests: { ...current.value } },
  });
  if (!appended.ok) return appended;
  return { ok: true, value: { created: true } };
}

/**
 * True once a control baseline exists: a run has started or the artifacts are pinned. A feature
 * with neither has nothing to re-pin, so a criteria-only acceptance must not be refused for it.
 */
export async function hasControlBaseline(
  projectRoot: string,
  featureId: string,
): Promise<Result<boolean>> {
  const baseline = await readBaseline(projectRoot, featureId);
  if (!baseline.ok) return baseline;
  return { ok: true, value: baseline.value.started || baseline.value.pins !== undefined };
}

export interface AcceptControlPinsOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  /** The DECLARED actor (ADR-0021); anything other than human refuses. */
  readonly actor: JournalActor;
  /** Report the drift without re-pinning. */
  readonly preview?: boolean;
}

export interface ControlPinsReport {
  readonly featureId: string;
  /** The artifacts that moved. For a legacy run with no pin, all three. */
  readonly changed: readonly ControlArtifact[];
  /** The digests this acceptance replaces, or null for a legacy run. */
  readonly previous: ControlDigests | null;
  /** The new baseline (in preview, the baseline that would be written). */
  readonly digests: ControlDigests;
  readonly noOp: boolean;
  readonly preview: boolean;
}

function agentRefusal(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `kit accept-changes ${featureId} re-pins the plan, spec and profile: a human ` +
        `decision. An agent may not define the baseline its own evidence is judged against. ` +
        `Run it from a human terminal (without --host or KIT_HOST set).`,
    ),
  };
}

function nothingPinned(featureId: string): Result<never> {
  return {
    ok: false,
    error: Errors.contractInvalid(
      `Nothing to accept for ${featureId}: no run has started, so nothing is pinned.`,
    ),
  };
}

function reportFor(
  opts: AcceptControlPinsOptions,
  pins: ControlDigests | undefined,
  digests: ControlDigests,
): Omit<ControlPinsReport, 'noOp'> {
  const changed: ControlArtifact[] =
    pins === undefined ? [...CONTROL_ARTIFACTS] : driftedArtifacts(pins, digests);
  return {
    featureId: opts.featureId,
    changed,
    previous: pins ?? null,
    digests,
    preview: opts.preview ?? false,
  };
}

/**
 * The human decision behind a change to the plan, spec or profile: re-pin, and journal
 * `control.accepted` so the phase gates accept the new baseline. Human-only, like the criteria
 * acceptance it sits beside.
 */
export async function acceptControlPins(
  opts: AcceptControlPinsOptions,
): Promise<Result<ControlPinsReport>> {
  const idCheck = validateFeatureId(opts.featureId);
  if (!idCheck.ok) return idCheck;
  if (opts.actor.kind !== 'human') return agentRefusal(opts.featureId);
  const baseline = await readBaseline(opts.projectRoot, opts.featureId);
  if (!baseline.ok) return baseline;
  const { pins, started } = baseline.value;
  if (pins === undefined && !started) return nothingPinned(opts.featureId);
  const current = await currentControlDigests(opts.projectRoot, opts.featureId);
  if (!current.ok) return current;
  const report = reportFor(opts, pins, current.value);
  if (pins !== undefined && report.changed.length === 0) {
    return { ok: true, value: { ...report, noOp: true } };
  }
  if (report.preview) return { ok: true, value: { ...report, noOp: false } };
  return recordAcceptance(opts, report);
}

async function recordAcceptance(
  opts: AcceptControlPinsOptions,
  report: Omit<ControlPinsReport, 'noOp'>,
): Promise<Result<ControlPinsReport>> {
  const appended = await appendJournalEvent(opts.projectRoot, {
    featureId: opts.featureId,
    kind: 'control.accepted',
    actor: opts.actor,
    payload: {
      previous: report.previous,
      digests: { ...report.digests },
      changed: [...report.changed],
    },
  });
  if (!appended.ok) return appended;
  const readBack = await readBaseline(opts.projectRoot, opts.featureId);
  if (!readBack.ok || !sameDigests(readBack.value.pins, report.digests)) {
    return refusal(
      `The acceptance for ${opts.featureId} did not persist in the journal, so the phase gates ` +
        `would refuse the change. Inspect \`kit journal ${opts.featureId} --verify\` and re-run ` +
        `\`kit accept-changes ${opts.featureId}\`.`,
    );
  }
  return { ok: true, value: { ...report, noOp: false } };
}
