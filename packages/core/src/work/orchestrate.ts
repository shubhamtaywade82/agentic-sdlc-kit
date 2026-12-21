// packages/core/src/work/orchestrate.ts
//
// Universal work orchestration — the engine.
//
// Ties together: WorkRequest → WorkIntent → WorkContext → WorkPlan →
// EvidenceEnvelope. This is the single entry point for any engineering
// request. It does NOT authorize operations (the autonomy policy does
// that) and does NOT start governed runs by itself.

import type {
  WorkRequest,
  WorkIntent,
  WorkContext,
  WorkPlan,
  EvidenceEnvelope,
} from '@agentic-sdlc-kit/contracts';
import type { WorkRoute } from '@agentic-sdlc-kit/contracts';
import { inferWorkIntent } from './work-intent.js';
import { buildWorkContext } from './work-context.js';
import { buildWorkPlan } from './work-plan.js';
import { createEvidenceEnvelope } from './evidence.js';

export interface OrchestrationInput {
  readonly request: WorkRequest;
  readonly route: WorkRoute;
  readonly contextInput: Parameters<typeof buildWorkContext>[0];
  readonly planInput: Omit<Parameters<typeof buildWorkPlan>[0], 'requestId' | 'intent' | 'context'>;
  /** Pre-built context (overrides contextInput). */
  readonly context?: WorkContext;
}

export interface OrchestrationResult {
  readonly intent: WorkIntent;
  readonly context: WorkContext;
  readonly plan: WorkPlan;
  readonly evidence: EvidenceEnvelope;
}

/**
 * Orchestrate a universal work request.
 *
 * Pipeline:
 *   1. Infer WorkIntent from WorkRequest + WorkRoute
 *   2. Build WorkContext from repository state
 *   3. Build WorkPlan from intent, context, and tasks
 *   4. Create EvidenceEnvelope for tracking
 *
 * This is a pure function — no side effects, no I/O, no authorization.
 * The caller (CLI, host adapter, or agent) handles execution.
 */
export function orchestrateWork(input: OrchestrationInput): OrchestrationResult {
  const intent = inferWorkIntent(input.request, input.route);

  const context = input.context ?? buildWorkContext(input.contextInput);

  const plan = buildWorkPlan({
    requestId: input.request.id,
    intent,
    context,
    ...input.planInput,
  });

  const evidence = createEvidenceEnvelope({
    requestId: input.request.id,
    summary: `Work request: ${input.request.text.slice(0, 100)}`,
    newRecords: [],
    verdict: null,
    limitations: context.limitations.map((l) => l.description),
  });

  return { intent, context, plan, evidence };
}
