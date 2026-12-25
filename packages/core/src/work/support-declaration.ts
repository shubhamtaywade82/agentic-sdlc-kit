// packages/core/src/work/support-declaration.ts
//
// Universal work orchestration — support promotion (D6-SUPPORT-01).

import type { SupportAssessment, SupportDeclaration } from '@agentic-sdlc-kit/contracts';
import { supportAssessmentSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface AssessSupportInput {
  readonly declarations: readonly SupportDeclaration[];
  readonly limitations?: readonly string[];
}

/**
 * Assess support declarations. A declaration is sufficient only when it has at
 * least one evidence ref and a named owner. Support is never promoted beyond
 * what evidence supports.
 */
export function assessSupport(input: AssessSupportInput): Result<SupportAssessment> {
  const insufficient: string[] = [];
  for (const d of input.declarations) {
    if (d.evidenceRefs.length === 0 || !d.owner) {
      insufficient.push(d.activity);
    }
  }
  const ok = input.declarations.length > 0 && insufficient.length === 0;

  const limitations = [...(input.limitations ?? [])];
  for (const d of input.declarations) {
    limitations.push(...d.limitations);
  }
  if (insufficient.length > 0) {
    limitations.push(`Insufficient evidence for: ${insufficient.join(', ')}`);
  }

  const candidate: SupportAssessment = {
    schemaVersion: 1,
    declarations: [...input.declarations],
    ok,
    insufficient,
    limitations,
  };

  const parsed = supportAssessmentSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`support assessment invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
