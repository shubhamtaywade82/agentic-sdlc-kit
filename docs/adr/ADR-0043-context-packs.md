# ADR-0043: Context Packs per Delegate

Status: accepted (2026-12-12)

## Context

PORT-8 of the cursor-sdlc-kit synthesis. Their finding: agents
re-read the repository on every call, burning the context budget on
what a script could have told them once. Their fix was three
mechanisms — repo map, hash-sealed notes with automatic `[STALE]`
marks, and per-delegate context packs. The kit ports the two that fit
its trust model (the repo map is covered by code-intelligence for
indexed projects and by `kit context` for the rest).

## Decision

1. **Module cards** (`.ai-kit/state/context-pack/cards/*.json`): one
   card per module area — purpose, PUBLIC API WORTH REUSING (the
   cursor kit's key row: the next delegate extends instead of
   rewriting), gotchas, tests — sealed with the sha256 of the
   concatenated contents of the files it describes. Freshness is
   honest arithmetic: `cardFreshness` re-hashes the files TODAY;
   `fresh` only when the hash still matches; `stale` when any file
   drifted (with the changed-file list); `missing-files` when every
   file is gone.

2. **The kit reads cards; agents write them.** A card is kit state,
   like a feature run or a tuning proposal: the delegate (or the
   onboarding flow) writes the JSON; the kit validates shape, lists,
   and grades. The kit never writes cards itself — no scan in the
   loop, no model-opinion prose presented as fact. `writtenBy` is
   recorded, never trusted.

3. **Context packs** (`kit context --pack <task-id> --feature <id>`):
   the delegate's briefing for one task — the task's acceptance
   criteria (the ONLY ones in scope), its likely files, the module
   cards covering them (fresh first), and honest notes for uncovered
   files. STALE cards ride along MARKED (`[STALE: file…]` + "re-verify
   before trusting the details") — the pack never hides a stale card
   and never drops it silently, because a stale card is still better
   than no card when it says so.

4. **Bounded and honest about the bound**: the rendered pack is
   capped (`MAX_PACK_CHARS`, 12,000 — the cursor kit's number); on
   overflow the pack truncates CARDS (criteria and verdicts stay) and
   reports `truncated` + a note. `--cards` lists the store with
   per-card verdicts.

## Consequences

- A delegate's first read is the pack, not the repository: criteria in
  scope, the files, the reusable API, the gotchas, and the truth
  about how old that knowledge is.
- The honest limit is the card's content: cards are written by an
  agent and checked only by hash-based staleness — wrong cards
  mislead every later story. The pack always shows the freshness
  verdict and the write time so the reader can weigh it.
- Freshness is cheap and deterministic (sha256 over the described
  files), so `--cards` is a script run, not a scan.
- This composes with PORT-11: the near-clone gate points the PLANNER
  at existing symbols; the cards tell the DELEGATE what those symbols
  are worth reusing for.
