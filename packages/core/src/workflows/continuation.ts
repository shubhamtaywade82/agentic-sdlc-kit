// packages/core/src/workflows/continuation.ts
//
// Whether a driver may take the next step without asking a person. The answer is
// derived only from the kit's own next action, never from model output.

import type { NextAction } from '@agentic-sdlc-kit/contracts';

export interface ContinuationDecision {
  readonly kind: 'continue' | 'done' | 'wait' | 'pause';
  readonly reason: string;
  /** Present only when `kind` is 'continue'. */
  readonly nextInvocation?: string;
}

export function decideContinuation(_action: NextAction): ContinuationDecision {
  return { kind: 'done', reason: 'not implemented' };
}
