// packages/core/src/work/work-projection.ts
//
// Universal work orchestration — single work-projection writer (D6-LIFECYCLE-01).

import type { SingleWriterAssertion, WorkProjection } from '@agentic-sdlc-kit/contracts';
import { singleWriterAssertionSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface SingleWriterInput {
  readonly projections: readonly WorkProjection[];
}

/**
 * Assert that at most one authoritative writer exists per scope.
 * Non-authoritative (presentation) projections never violate.
 */
export function assertSingleWriter(input: SingleWriterInput): Result<SingleWriterAssertion> {
  const violations: string[] = [];
  const authoritativeByScope = new Map<string, string[]>();

  for (const p of input.projections) {
    if (!p.authoritative) continue;
    const owners = authoritativeByScope.get(p.scope) ?? [];
    owners.push(p.writer);
    authoritativeByScope.set(p.scope, owners);
  }

  for (const [scope, owners] of authoritativeByScope) {
    if (owners.length > 1) {
      violations.push(`scope ${scope} has multiple authoritative writers: ${owners.join(', ')}`);
    }
  }

  const candidate: SingleWriterAssertion = {
    schemaVersion: 1,
    projections: [...input.projections],
    violations,
    ok: violations.length === 0,
  };

  const parsed = singleWriterAssertionSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`single-writer assertion invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
