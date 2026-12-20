// packages/contracts/src/control-plane/tdd-gate-vocabulary.ts
//
// The host TDD write-gate vocabulary: the phases a host stores between test
// runs, the events it reports, and the transition result. The Kit owns TDD
// transitions (ADR-ECO-003, ADR-0051); a host such as agentic-mods
// tdd-conductor only stores the phase and reports events. Published on its own
// subpath, @agentic-sdlc-kit/contracts/tdd-gate, so the gate can be bundled
// into an installed hook without zod or the rest of the contracts root.
//
// These gate phases are not the workflow engine's TddPhase (tdd/cycle.ts):
// that one names the step a task is waiting for; a gate phase names the last
// step the host verified ('red' means a failing test was observed, so
// production code may now be written).
//
// Invariant: this module has no runtime imports.

export const TDD_GATE_PHASES = ['idle', 'red', 'green', 'refactor', 'complete'] as const;
export type TddGatePhase = (typeof TDD_GATE_PHASES)[number];

export const TDD_GATE_EVENTS = [
  'red-verified',
  'red-rejected',
  'green-verified',
  'green-rejected',
  'refactor',
  'complete',
  'exception',
] as const;
export type TddGateEvent = (typeof TDD_GATE_EVENTS)[number];

/** A legal transition gives the next phase; an illegal one says why. */
export type TddGateTransition =
  | { readonly ok: true; readonly phase: TddGatePhase }
  | { readonly ok: false; readonly reason: string };

/**
 * The write verdict a host applies to a production-code write (ADR-0052).
 * `advise` means the write proceeds and the host shows the reason as a
 * nudge; only `deny` refuses it.
 */
export const TDD_WRITE_VERDICTS = ['allow', 'advise', 'deny'] as const;
export type TddWriteVerdictKind = (typeof TDD_WRITE_VERDICTS)[number];

/** Strictness names match the autonomy vocabulary (contracts/autonomy STRICTNESS_MODES). */
export type TddWriteStrictness = 'advisory' | 'enforced' | 'lockdown';

export interface TddWriteContext {
  readonly strictness: TddWriteStrictness;
  /** A Kit-governed run (`kit feature` / `kit fix`) is active for this workspace. */
  readonly governedRunActive: boolean;
}

export interface TddWriteVerdict {
  readonly verdict: TddWriteVerdictKind;
  readonly reason: string;
}
