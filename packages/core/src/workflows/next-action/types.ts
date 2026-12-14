// packages/core/src/workflows/next-action/types.ts
// Option contract and phase type shared by the next-action modules.

import type { TaskRunState } from '../tdd-run-store.js';

export interface NextActionOptions {
  readonly projectRoot: string;
  readonly featureId: string;
  readonly mode?: 'feature' | 'review';
}

/** A task phase that still needs work. `completed` never reaches action construction. */
export type ActivePhase = Exclude<TaskRunState['phase'], 'completed'>;
