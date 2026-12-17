// packages/contracts/src/context/context-pack.ts
//
// Context packs per delegate (PORT-8, from the cursor-kit synthesis;
// ADR-0043). The cursor kit's finding: agents re-read the repository
// on every call, burning the context budget on things a script could
// have told them once. Their fix was three mechanisms — repo map,
// notes, context packs — of which the kit ports the two that fit its
// trust model:
//
//   MODULE CARDS: one card per module area the project records once
//   (purpose, public API worth reusing, gotchas), sealed with the
//   content hash of the files it describes. When a file changes, the
//   card is honestly [STALE] — the kit re-hashes and never guesses
//   freshness.
//
//   CONTEXT PACKS: the delegate's briefing for one task — the task's
//   acceptance criteria, the likely files with their fresh module
//   cards, and the [STALE] warning where the cards have drifted.
//   Capped (MAX_PACK_CHARS); advisory (a pack with a stale card says
//   so); read from kit state, never fabricated.
//
// Honest limits (ADR-0043): cards are written by an agent and checked
// only by hash-based staleness and their length bound — wrong cards
// mislead every later story, so the pack always shows the card's age
// and freshness verdict. The kit does not write cards itself (no scan
// in the loop); `kit context --cards` reports what exists.

import { z } from 'zod';

export const CONTEXT_PACK_SCHEMA_VERSION = 1 as const;

/** Cap on the rendered pack (the cursor kit ships 12,000 chars). */
export const MAX_PACK_CHARS = 12_000;

/** Cap per card body (the cursor kit ships 240-char notes; a card is richer). */
export const MAX_CARD_CHARS = 4_000;

export const ModuleCardSchema = z.object({
  schemaVersion: z.literal(CONTEXT_PACK_SCHEMA_VERSION),
  /** Module area name, e.g. 'packages/core/src/planning'. */
  module: z.string().min(1),
  /** One line: what this module is for. */
  purpose: z.string().min(1),
  /** Public API worth reusing: symbol names + one-line why (the cursor kit's card row). */
  publicApi: z.array(z.object({ symbol: z.string().min(1), why: z.string().min(1) })).default([]),
  /** Gotchas the next delegate must know (bounded count). */
  gotchas: z.array(z.string().min(1)).max(20).default([]),
  /** Tests that cover this module (paths). */
  tests: z.array(z.string()).default([]),
  /** The files the card describes; their CURRENT content hash seals the card. */
  files: z.array(z.string().min(1)).min(1).max(50),
  /** sha256 over the concatenated file contents at card-write time. */
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  /** Optional per-file seals for precise stale-file reporting. */
  fileHashes: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/)).optional(),
  /** When the card was written (ISO). */
  writtenAt: z.string().min(1),
  /** The agent host that wrote it (recorded, not trusted). */
  writtenBy: z.string().min(1).optional(),
});
export type ModuleCard = z.infer<typeof ModuleCardSchema>;

export const CardFreshnessSchema = z.enum(['fresh', 'stale', 'missing-files']);
export type CardFreshness = z.infer<typeof CardFreshnessSchema>;

/** One card with its verdict — the pack never hides a stale card. */
export const PackedCardSchema = ModuleCardSchema.extend({
  freshness: CardFreshnessSchema,
  /** For stale: which files changed since the card was written (bounded). */
  changedFiles: z.array(z.string()).default([]),
});
export type PackedCard = z.infer<typeof PackedCardSchema>;

/** The delegate's briefing for one task. */
export const ContextPackSchema = z.object({
  schemaVersion: z.literal(CONTEXT_PACK_SCHEMA_VERSION),
  /** The feature + task this pack briefs. */
  featureId: z.string().min(1),
  taskId: z.string().min(1),
  /** The task's acceptance criteria, copied from the plan (in scope, nothing else). */
  acceptanceCriteria: z.array(z.string().min(1)),
  /** The task's likely files, from the plan. */
  likelyFiles: z.array(z.string()),
  /** Module cards covering the likely files, newest-written first, capped. */
  cards: z.array(PackedCardSchema),
  /** Honest notes: files with no card, unreadable files, plan problems. */
  notes: z.array(z.string()).default([]),
  /** Rendered length of the text form (checked against MAX_PACK_CHARS). */
  renderedChars: z.number().int().nonnegative(),
  /** True when the rendered form had to be truncated to fit the cap. */
  truncated: z.boolean(),
});
export type ContextPack = z.infer<typeof ContextPackSchema>;
