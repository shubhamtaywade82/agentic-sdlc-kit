// packages/core/src/work/portability-profile.ts
//
// Universal work orchestration — host/runtime portability (D6-PORTABILITY-01).

import type { PortabilityAssessment, PortabilityProfile } from '@agentic-sdlc-kit/contracts';
import { portabilityAssessmentSchema } from '@agentic-sdlc-kit/contracts';
import { Errors, type Result } from '@agentic-sdlc-kit/contracts';

export interface AssessPortabilityInput {
  readonly profile: PortabilityProfile;
  readonly passingScenarios: readonly string[];
  readonly limitations?: readonly string[];
}

export function assessPortability(input: AssessPortabilityInput): Result<PortabilityAssessment> {
  const passing = new Set(input.passingScenarios);
  const missingTests = input.profile.supportedScenarios.filter((s) => !passing.has(s));
  const ok = missingTests.length === 0 && input.profile.supportedScenarios.length > 0;

  const limitations = [...(input.limitations ?? []), ...input.profile.limitations];
  if (missingTests.length > 0) {
    limitations.push(`Missing passing tests for: ${missingTests.join(', ')}`);
  }

  const candidate: PortabilityAssessment = {
    schemaVersion: 1,
    hostId: input.profile.hostId,
    ok,
    missingTests,
    limitations,
  };

  const parsed = portabilityAssessmentSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: Errors.contractInvalid(`portability assessment invalid: ${parsed.error.message}`) };
  }
  return { ok: true, value: parsed.data };
}
