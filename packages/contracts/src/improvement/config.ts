// packages/contracts/src/improvement/config.ts
//
// `.ai-kit/improvement.yml` (ADR-0028, ADR-0008). Unknown keys are errors, never ignored.
// Every capability that records or sends anything is off unless the user turns it on.

import { z } from 'zod';

export const ImprovementConfigSchema = z
  .object({
    version: z.literal(1),
    kitFeedback: z
      .object({
        // Opt-in: record sanitized kit failures locally. Recording never sends anything;
        // submission is a separate, explicit command run by the user.
        capture: z.boolean().default(false),
      })
      .strict()
      .prefault({}),
  })
  .strict();
export type ImprovementConfig = z.infer<typeof ImprovementConfigSchema>;

export const DEFAULT_IMPROVEMENT_CONFIG: ImprovementConfig = {
  version: 1,
  kitFeedback: { capture: false },
};
