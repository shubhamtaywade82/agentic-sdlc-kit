// packages/core/src/work/component-outcome.ts
//
// Universal work orchestration — per-component and aggregate outcomes (D5-OUT-01).

import type { AggregateOutcome, ComponentOutcome } from '@agentic-sdlc-kit/contracts';
import { aggregateOutcomeSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface EvaluateAggregateInput {
  readonly componentOutcomes: readonly ComponentOutcome[];
  readonly requiredComponentIds?: readonly string[];
  readonly limitations?: readonly string[];
}

/**
 * Evaluate an aggregate outcome. The aggregate is `completed` only when every
 * required component is completed; otherwise `partial`. A failed required
 * component makes the aggregate `failed`. External delivery actions remain
 * separate and are never implied.
 */
export function evaluateAggregateOutcome(input: EvaluateAggregateInput): Result<AggregateOutcome> {
  const required = new Set(input.requiredComponentIds ?? input.componentOutcomes.map((c) => c.componentId));
  const requiredOutcomes = input.componentOutcomes.filter((c) => required.has(c.componentId));

  const anyFailed = requiredOutcomes.some((c) => c.status === 'failed');
  const allCompleted = requiredOutcomes.length > 0 && requiredOutcomes.every((c) => c.status === 'completed');

  const status = anyFailed ? 'failed' : allCompleted ? 'completed' : 'partial';

  const limitations = [...(input.limitations ?? [])];
  for (const c of requiredOutcomes) {
    if (c.status !== 'completed') {
      limitations.push(`Component ${c.componentId} is ${c.status}; aggregate outcome is ${status}`);
    }
  }

  const candidate: AggregateOutcome = {
    schemaVersion: 1,
    status,
    componentOutcomes: [...input.componentOutcomes],
    limitations,
  };

  const parsed = aggregateOutcomeSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`aggregate outcome invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
