// packages/contracts/src/ecosystem/status.ts
//
// `ecosystem-status/1`: the read-only snapshot of how the kit is linked to the other tools in the
// ecosystem (memory, repository intelligence, the Rails pack, the Claude Code mod). The kit produces
// it; hosts and the mod consume it. Every shape is strict: an unknown key fails the parse, so a
// consumer never reads a field the producer did not promise.
//
// The contract carries facts, never verdicts. A component that is absent is `present: false`; nothing
// here says a gate passed.

import { z } from 'zod';

export const ECOSYSTEM_STATUS_SCHEMA_VERSION = 1 as const;

// Component ids are open: a registered server or pack names itself. The kit never hard-codes the
// technology packs it links to (ADR-0023 §4), so the id is a kebab-case string, not an enum.
export const ECOSYSTEM_COMPONENT_ID = /^[a-z][a-z0-9-]*$/;

export const EcosystemComponentSchema = z.strictObject({
  id: z.string().regex(ECOSYSTEM_COMPONENT_ID),
  /** The component is reachable from this machine: installed, on PATH, or registered. */
  present: z.boolean(),
  /** Where the evidence came from, for example `self`, `path` or `user-registry`. */
  source: z.string().min(1),
  /** Human-readable reason, shown verbatim by `/nemesis doctor`. */
  detail: z.string().min(1),
});
export type EcosystemComponent = z.infer<typeof EcosystemComponentSchema>;

export const EcosystemStatusSchema = z.strictObject({
  schemaVersion: z.literal(ECOSYSTEM_STATUS_SCHEMA_VERSION),
  kitVersion: z.string().min(1),
  /** The repository the status describes. */
  root: z.string().min(1),
  components: z.array(EcosystemComponentSchema),
});
export type EcosystemStatus = z.infer<typeof EcosystemStatusSchema>;
