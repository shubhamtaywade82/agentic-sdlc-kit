// packages/core/src/verification/process-runner/isolation.ts
// Isolation evidence and the container-name sequence shared by every container the runner names.

import type { ExecutionPlan } from '../isolated-execution.js';

/**
 * One monotonic counter for every container the runner names, shared by the
 * report path (`run`) and the task-targeted path (`runCommand`): commands
 * that land in the same millisecond still get distinct `--name` values, so
 * concurrent runners cannot collide (a name collision is a hard container
 * error, not a retry).
 */
let containerSequence = 0;

export function nextContainerSequence(): number {
  return containerSequence++;
}

/** The evidence line that says WHERE the command ran. One per check. */
export function isolationEvidence(plan: ExecutionPlan): string[] {
  if (!plan.ok) return [];
  if (plan.kind === 'container') {
    const image = plan.isolation.image;
    return [`isolation: container (runtime=${plan.isolation.runtime}, image=${image})`];
  }
  return plan.note ? [`isolation: advisory fallback to host (${plan.note})`] : [];
}
