// packages/core/src/planning/control-baseline.ts
//
// What the journal records as the control pins (B-01). This is the one place that decides which pin a
// trusted journal holds; control-pins.ts decides what a drift against that pin means. The rules that
// make a pin trustworthy live here, so each is a single reviewable function:
//   - a pin is written once, at start (`control.pinned`); a re-pin is a human `control.accepted`;
//   - a `control.accepted` from a non-human actor never moves the pins;
//   - the journal is read only through the trusted reader (hash chain and tail anchor);
//   - run state without its journal is a deleted history, so it is "started", not "fresh".

import { promises as fs } from 'node:fs';
import { Errors, type JournalEvent, type Result } from '@agentic-sdlc-kit/contracts';
import type { ControlDigests } from './control-digests.js';
import { journalPath } from '../workflows/journal.js';
import { readTrustedJournal } from '../workflows/journal-trust.js';
import { featureRunPath } from '../workflows/tdd-run-store.js';

const PIN_KINDS: ReadonlySet<string> = new Set(['control.pinned', 'control.accepted']);

export interface Baseline {
  /** A `workflow.started` record exists, or run state exists without its journal: a run has begun. */
  readonly started: boolean;
  /** The pin the trusted journal records, or undefined when none exists. */
  readonly pins: ControlDigests | undefined;
}

export function refusal(message: string): Result<never> {
  return { ok: false, error: Errors.verificationFailed(message) };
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

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(() => true, () => false);
}

/**
 * A missing journal means nothing has started, unless run state exists: state without its journal is a
 * run whose history was deleted, so it counts as started and cannot pass as a fresh feature. An existing
 * journal is read only through the trusted reader.
 */
export async function readBaseline(projectRoot: string, featureId: string): Promise<Result<Baseline>> {
  if (!(await exists(journalPath(projectRoot, featureId)))) {
    const runState = await exists(featureRunPath(projectRoot, featureId));
    return { ok: true, value: { started: runState, pins: undefined } };
  }
  const journal = await readTrustedJournal(projectRoot, featureId);
  if (!journal.ok) return journal;
  return baselineFrom(featureId, journal.value);
}

function baselineFrom(featureId: string, events: readonly JournalEvent[]): Result<Baseline> {
  let started = false;
  let pins: ControlDigests | undefined;
  for (const event of events) {
    if (event.kind === 'workflow.started') started = true;
    if (!PIN_KINDS.has(event.kind)) continue;
    const digests = digestsFrom(event.payload);
    if (digests === undefined) {
      return refusal(`Journal ${featureId} carries a malformed ${event.kind} record (no digests).`);
    }
    const refused = pinRecordRefusal(featureId, event, pins);
    if (refused !== undefined) return refused;
    pins = digests;
  }
  return { ok: true, value: { started, pins } };
}

/** Why a pin-kind record may not move the pins, or undefined when it may. */
function pinRecordRefusal(
  featureId: string,
  event: JournalEvent,
  pins: ControlDigests | undefined,
): Result<never> | undefined {
  if (event.kind === 'control.pinned' && pins !== undefined) {
    return refusal(
      `Journal ${featureId} records a second control.pinned. Pins are written once, at start; a re-pin ` +
        `is a human control.accepted.`,
    );
  }
  if (event.kind === 'control.accepted' && event.actor.kind !== 'human') {
    return refusal(
      `Journal ${featureId} records a control.accepted by a ${event.actor.kind} actor. Only a human ` +
        `acceptance moves the pins.`,
    );
  }
  return undefined;
}
