// packages/contracts/src/config/global-config.ts
//
// The user's global configuration: $XDG_CONFIG_HOME/agentic-sdlc-kit/config.yml, or the same under ~/.config.
// Strict, so a misspelt key fails closed instead of being silently ignored. Phase 2 adds one key,
// `stateDir`; other keys arrive with the phases that need them.
//
// `strictness` (UEO-G1, Q2): this file lives outside every repository, so it is the trusted Kit config the
// route's strictness comes from. A repository's `.ai-kit/project.yml` may only tighten it.

import path from 'node:path';
import { z } from 'zod';
import { STRICTNESS_MODES } from '../control-plane/autonomy-vocabulary.js';

export const GlobalConfigSchema = z
  .object({
    stateDir: z
      .string()
      .refine((value) => path.isAbsolute(value), 'must be an absolute path')
      .optional(),
    strictness: z.enum(STRICTNESS_MODES).optional(),
  })
  .strict();

export type GlobalConfig = z.infer<typeof GlobalConfigSchema>;
