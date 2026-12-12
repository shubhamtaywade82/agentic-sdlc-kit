// packages/core/src/workflows/application/transitions.ts
//
// Application workflow state machine. Pure functions; no side effects.
//
// Enforces the transition table in
// packages/contracts/src/application/application-transitions.ts.
//
// INVARIANTS:
//   - completed and failed are terminal.
//   - `complete` is only allowed from the `release` stage.
//   - `revise` can only move to a prior stage (per revisableFrom()).
//   - Revising does not change status (stays in_progress).
//   - A gated transition without a valid PASS result moves to `blocked`
//     and leaves the stage unchanged (NEMESIS T1.1).

import {
  Errors,
  type Result,
  type ApplicationContext,
  type ApplicationState,
  type ApplicationStage,
  type ApplicationStatus,
  type ApplicationTransition,
  type GateId,
  type GateResult,
} from '@agentic-sdlc-kit/contracts';
import {
  COMPLETABLE_STAGES,
  STAGE_ORDER,
  TARGET_STATUS,
  TRANSITIONS_BY_STATUS,
  revisableFrom,
} from '@agentic-sdlc-kit/contracts';
import { requiredGatesForAdvance, validateGateResults } from './gates.js';
import { validateContextForStage } from './validators.js';

export interface TransitionOptions {
  now?: () => string;
  reviseTo?: ApplicationStage;
  gates?: readonly GateResult[];
  context?: ApplicationContext;
}

const EMPTY_CONTEXT: ApplicationContext = { openDecisions: [] };

/**
 * The gates a transition must cross. `block` and `fail` are failure
 * paths, not forward advances, so they carry no gate.
 */
function requiredGatesFor(
  state: ApplicationState,
  t: ApplicationTransition,
): readonly GateId[] {
  switch (t) {
    case 'start':
      return ['G-PREFLIGHT'];
    case 'advance':
      return requiredGatesForAdvance(state.stage);
    case 'complete':
      return ['G-RELEASE'];
    case 'revise':
      return ['G-SPEC'];
    case 'resume':
      return state.blockedGateIds ?? [];
    case 'block':
    case 'fail':
      return [];
  }
}

/**
 * Stop at a gate: status becomes blocked, the stage does not move, and
 * the exact gates that must be corrected are recorded for resume.
 */
function blockedOn(
  state: ApplicationState,
  gateIds: readonly GateId[],
  reason: string,
  now: () => string,
): Result<ApplicationState> {
  const at = now();
  const stageHistory = state.stageHistory.map((entry, index, all) =>
    index === all.length - 1 && entry.exitedAt === undefined
      ? { ...entry, exitedAt: at, outcome: 'blocked' as const }
      : entry,
  );
  stageHistory.push({ stage: state.stage, enteredAt: at });

  return {
    ok: true,
    value: {
      ...state,
      status: 'blocked',
      stageHistory,
      blockedGateIds: [...gateIds],
      blockedReason: reason,
    },
  };
}

const STAGE_OUTCOMES: Partial<
  Record<ApplicationTransition, NonNullable<ApplicationState['stageHistory'][number]['outcome']>>
> = {
  advance: 'advanced',
  block: 'blocked',
  complete: 'completed',
  fail: 'failed',
  revise: 'revised',
};

export function canTransition(from: ApplicationStatus, transition: ApplicationTransition): boolean {
  return TRANSITIONS_BY_STATUS[from].includes(transition);
}

/**
 * Apply a transition. For `advance`, the stage moves to the next in
 * STAGE_ORDER. For `revise`, the caller must specify the target stage in
 * the second argument; it must be in revisableFrom(currentStage).
 *
 * `now` is injectable for deterministic tests.
 */
export function transition(
  state: ApplicationState,
  t: ApplicationTransition,
  opts: TransitionOptions = {},
): Result<ApplicationState> {
  const now = opts.now ?? (() => new Date().toISOString());
  if (!canTransition(state.status, t)) {
    return {
      ok: false,
      error: Errors.internal(`invalid transition ${t} from status ${state.status}`, {
        from: state.status,
        transition: t,
      }),
    };
  }

  // complete: only allowed from the release stage.
  if (t === 'complete' && !COMPLETABLE_STAGES.includes(state.stage)) {
    return {
      ok: false,
      error: Errors.internal(
        `complete is only allowed from stage(s): ${COMPLETABLE_STAGES.join(', ')}; current stage is ${state.stage}`,
        { stage: state.stage },
      ),
    };
  }

  // revise: target stage must be in revisableFrom(currentStage).
  if (t === 'revise') {
    if (!opts.reviseTo) {
      return {
        ok: false,
        error: Errors.internal('revise requires reviseTo', {}),
      };
    }
    const allowed = revisableFrom(state.stage);
    if (!allowed.includes(opts.reviseTo)) {
      return {
        ok: false,
        error: Errors.internal(
          `cannot revise from ${state.stage} to ${opts.reviseTo}; allowed: ${allowed.join(', ') || '(none)'}`,
          { from: state.stage, to: opts.reviseTo },
        ),
      };
    }
  }

  let nextStage: ApplicationStage = state.stage;
  if (t === 'advance') {
    const idx = STAGE_ORDER.indexOf(state.stage);
    const next = STAGE_ORDER[idx + 1];
    if (!next) {
      return {
        ok: false,
        error: Errors.internal(`no stage after ${state.stage}`, { stage: state.stage }),
      };
    }
    nextStage = next;
  } else if (t === 'revise' && opts.reviseTo) {
    nextStage = opts.reviseTo;
  }

  // A forward transition is impossible without a valid gate. Failure
  // paths (block/fail) do not advance and are not gated.
  if (t !== 'block' && t !== 'fail') {
    const required = requiredGatesFor(state, t);
    const gateCheck = validateGateResults(required, opts.gates);
    if (!gateCheck.ok) {
      return blockedOn(state, required, gateCheck.error.message, now);
    }

    const contextCheck = validateContextForStage(nextStage, opts.context ?? EMPTY_CONTEXT);
    if (!contextCheck.ok) {
      return blockedOn(state, required, contextCheck.error.message, now);
    }
  }

  const outcome = STAGE_OUTCOMES[t];
  const stageHistory = state.stageHistory.map((entry, index, all) => {
    if (index === all.length - 1 && entry.exitedAt === undefined) {
      return outcome === undefined
        ? { ...entry, exitedAt: now() }
        : { ...entry, exitedAt: now(), outcome };
    }
    return entry;
  });
  stageHistory.push({
    stage: nextStage,
    enteredAt: now(),
  });

  const revisions =
    t === 'revise'
      ? [
          ...state.revisions,
          {
            fromStage: state.stage,
            toStage: nextStage,
            reason: `revise at ${now()}`,
            revisedAt: now(),
          },
        ]
      : state.revisions;

  const nextState: ApplicationState = {
    ...state,
    status: TARGET_STATUS[t],
    stage: nextStage,
    startedAt: state.startedAt ?? (t === 'start' ? now() : undefined),
    stageHistory,
    revisions,
    blockedGateIds: undefined,
    blockedReason: undefined,
  };
  return { ok: true, value: nextState };
}

/**
 * Factory for a fresh application workflow state at the intake stage.
 */
export function createApplicationState(
  runId: string,
  now: () => string = () => new Date().toISOString(),
): ApplicationState {
  return {
    schemaVersion: 1,
    runId,
    status: 'pending',
    stage: 'intake',
    stageHistory: [{ stage: 'intake', enteredAt: now() }],
    revisions: [],
  };
}

export function isTerminal(status: ApplicationStatus): boolean {
  return status === 'completed' || status === 'failed';
}
