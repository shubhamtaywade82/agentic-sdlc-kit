// packages/core/src/tdd/host-gate.ts
//
// The host TDD write gate (ADR-0051). A host stores the gate phase and
// reports events; the Kit decides the transition and whether a production
// write is consistent with the phase. Pure: no I/O, no clock, no state.
//
// The transition table is the one agentic-mods tdd-conductor shipped, kept
// verbatim (including reason strings) so moving the authority here changes no
// behaviour. Outside the vocabulary the gate fails closed.

// Only the dependency-free vocabulary subpath, never the contracts root: the
// lightweight entry (gate-entry.ts) must not load zod. gate-entry.test.ts pins it.
import type {
  TddGateEvent,
  TddGatePhase,
  TddGateTransition,
  TddWriteContext,
  TddWriteVerdict,
} from '@agentic-sdlc-kit/contracts/tdd-gate';
import { TDD_GATE_EVENTS, TDD_GATE_PHASES } from '@agentic-sdlc-kit/contracts/tdd-gate';

const PHASES: ReadonlySet<string> = new Set(TDD_GATE_PHASES);
const EVENTS: ReadonlySet<string> = new Set(TDD_GATE_EVENTS);

const allow = (phase: TddGatePhase): TddGateTransition => ({ ok: true, phase });
const refuse = (reason: string): TddGateTransition => ({ ok: false, reason });

/** Legal transitions. A rejected run or an exception leaves the phase unchanged. */
export function nextTddGatePhase(current: TddGatePhase, event: TddGateEvent): TddGateTransition {
  if (!PHASES.has(current)) return refuse(`unknown TDD gate phase: ${String(current)}`);
  if (!EVENTS.has(event)) return refuse(`unknown TDD gate event: ${String(event)}`);
  switch (event) {
    case 'red-verified':
      if (current === 'idle' || current === 'refactor' || current === 'complete')
        return allow('red');
      return refuse(`RED is not valid from ${current}`);
    case 'green-verified':
      if (current === 'red') return allow('green');
      // A passing run during REFACTOR is the evidence that the refactor kept behaviour.
      if (current === 'refactor') return allow('refactor');
      return refuse(`GREEN is not valid from ${current}`);
    case 'refactor':
      if (current === 'green') return allow('refactor');
      return refuse(`REFACTOR needs GREEN first; now ${current}`);
    case 'complete':
      if (current === 'green' || current === 'refactor') return allow('complete');
      return refuse(`a cycle completes from GREEN or REFACTOR; now ${current}`);
    default:
      // red-rejected, green-rejected, exception: evidence that changes nothing.
      return allow(current);
  }
}

/**
 * Whether a production-code write is consistent with the phase: only after a
 * verified RED (implementation) or during REFACTOR. Test files are always
 * allowed (isTestPath); the host checks that first.
 */
export function productionWriteAllowed(phase: TddGatePhase): boolean {
  return phase === 'red' || phase === 'refactor';
}

const STRICTNESS: ReadonlySet<string> = new Set(['advisory', 'enforced', 'lockdown']);

/** Phases in which the host has no cycle in progress: nothing was started, or the last one ended. */
const NO_CYCLE: ReadonlySet<TddGatePhase> = new Set<TddGatePhase>(['idle', 'complete']);

const ADVISE_REASON =
  'no TDD cycle is active, so this write proceeds. If it changes behaviour, a failing test first ' +
  '(/tdd-cycle red <test>) gives the change evidence.';

/**
 * The verdict for a production-code write (ADR-0052). Inside a cycle the
 * write follows `productionWriteAllowed`. With no cycle in progress the write
 * is advised, not refused, unless a Kit-governed run is active or the
 * project chose `lockdown`: refactors, docs, config, spikes and existing-work
 * changes are legitimate work that never started a TDD cycle. Unknown phase
 * or strictness fails closed.
 */
export function tddWriteVerdict(phase: TddGatePhase, context: TddWriteContext): TddWriteVerdict {
  if (!PHASES.has(phase))
    return { verdict: 'deny', reason: `unknown TDD gate phase: ${String(phase)}` };
  if (!STRICTNESS.has(context.strictness))
    return { verdict: 'deny', reason: `unknown strictness: ${String(context.strictness)}` };
  if (productionWriteAllowed(phase)) return { verdict: 'allow', reason: `the cycle is ${phase}` };
  if (!NO_CYCLE.has(phase))
    return {
      verdict: 'deny',
      reason: `the cycle is ${phase}: refactor or complete it before more production code`,
    };
  if (context.governedRunActive)
    return { verdict: 'deny', reason: 'a Kit-governed run is active: write a failing test first' };
  if (context.strictness === 'lockdown')
    return { verdict: 'deny', reason: 'lockdown strictness: write a failing test first' };
  return { verdict: 'advise', reason: ADVISE_REASON };
}

// Spec-style suites: `_spec.rb` files and anything under a `spec/` directory (ADR-0052).
const TEST_PATH =
  /(\.test\.|\.spec\.|(^|\/)__tests__\/|(^|\/)tests?\/|(^|\/)spec\/|_test\.(go|py)$|_spec\.rb$|(^|\/)test_[^/]*\.py$)/;

/** Whether a path names a test file (POSIX or Windows separators). */
export function isTestPath(path: string): boolean {
  return TEST_PATH.test(path.replace(/\\/g, '/'));
}
