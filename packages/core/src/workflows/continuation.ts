// packages/core/src/workflows/continuation.ts
//
// Whether a driver may take the next step without asking a person. The answer is
// derived only from the kit's own next action, never from model output.

import { NextRequiredActionSchema, type NextAction } from '@agentic-sdlc-kit/contracts';

export interface ContinuationDecision {
  readonly kind: 'continue' | 'done' | 'wait' | 'pause';
  readonly reason: string;
  /** Present only when `kind` is 'continue'. */
  readonly nextInvocation?: string;
}

function waitReason(action: NextAction): string | null {
  if (action.blockingQuestions.length > 0) return action.blockingQuestions.join(' ');
  if (action.requiredAction === 'human.clarification') {
    return 'The run is held until a person answers its clarification questions.';
  }
  // A driver older than the protocol it reads stops rather than guesses (ADR-0021).
  if (!NextRequiredActionSchema.options.includes(action.requiredAction)) {
    return `Unknown required action '${action.requiredAction}'.`;
  }
  return null;
}

function pauseReason(action: NextAction): string | null {
  if (action.budget !== undefined && action.budget.usedRatio >= 1) {
    return `The run budget of ${action.budget.runMinutes} minutes is used up.`;
  }
  if (action.recoveryHint?.gapVerdict === 'oscillating') {
    return 'Attempts are alternating between two failure modes.';
  }
  return null;
}

/** Order matters: finished, then waiting on a person, then paused, then continue. */
export function decideContinuation(action: NextAction): ContinuationDecision {
  if (action.requiredAction === 'run.completed') {
    return { kind: 'done', reason: 'The run passed final verification.' };
  }
  const waiting = waitReason(action);
  if (waiting !== null) return { kind: 'wait', reason: waiting };
  const paused = pauseReason(action);
  if (paused !== null) return { kind: 'pause', reason: paused };
  return {
    kind: 'continue',
    reason: `Next action: ${action.requiredAction}${action.taskId ? ` ${action.taskId}` : ''}.`,
    nextInvocation: action.nextInvocation,
  };
}
