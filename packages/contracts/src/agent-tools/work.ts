// packages/contracts/src/agent-tools/work.ts
//
// The work intake tool (ADR-0052). Read-only: it classifies a request and
// returns a WorkRoute, the advice the Kit gives for it. Bounded input: the
// request text and up to five pasted attachments (logs, stack traces, URLs).

import { z } from 'zod';

export const WORK_TOOL_NAMES = ['kit_work_route'] as const;
export type WorkToolName = (typeof WORK_TOOL_NAMES)[number];

export const KitWorkRouteInputSchema = z
  .object({
    text: z.string().max(8000),
    attachments: z.array(z.string().max(20000)).max(5).optional(),
  })
  .strict();
export type KitWorkRouteInput = z.infer<typeof KitWorkRouteInputSchema>;
