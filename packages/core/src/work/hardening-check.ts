// packages/core/src/work/hardening-check.ts
//
// Universal work orchestration — production-readiness hardening (D6-HARDENING-01).

import type { HardeningAssessment, HardeningCheck } from '@agentic-sdlc-kit/contracts';
import { hardeningAssessmentSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface AssessHardeningInput {
  readonly checks: readonly HardeningCheck[];
  readonly limitations?: readonly string[];
}

export function assessHardening(input: AssessHardeningInput): Result<HardeningAssessment> {
  const failed = input.checks.filter((c) => c.status === 'fail').map((c) => c.id);
  const notRun = input.checks.filter((c) => c.status === 'not-run').map((c) => c.id);
  const ok = failed.length === 0 && notRun.length === 0 && input.checks.length > 0;

  const limitations = [...(input.limitations ?? [])];
  for (const c of input.checks) {
    limitations.push(...c.limitations);
  }
  if (notRun.length > 0) limitations.push(`Not-run checks: ${notRun.join(', ')}`);

  const candidate: HardeningAssessment = {
    schemaVersion: 1,
    checks: [...input.checks],
    ok,
    failed,
    notRun,
    limitations,
  };

  const parsed = hardeningAssessmentSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`hardening assessment invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
