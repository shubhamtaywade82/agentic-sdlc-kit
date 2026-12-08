// packages/contracts/src/config/global-config.ts
//
// The user's global configuration: $XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml, or the same under ~/.config.
// Strict, so a misspelt key fails closed instead of being silently ignored. Phase 2 adds one key,
// `stateDir`; other keys arrive with the phases that need them.

import path from 'node:path';
import { z } from 'zod';

export const GlobalConfigSchema = z
  .object({
    stateDir: z
      .string()
      .refine((value) => path.isAbsolute(value), 'must be an absolute path')
      .optional(),
  })
  .strict();

export type GlobalConfig = z.infer<typeof GlobalConfigSchema>;
