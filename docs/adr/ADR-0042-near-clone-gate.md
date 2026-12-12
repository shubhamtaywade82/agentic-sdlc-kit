# ADR-0042: Near-Clone Gate at Plan Validation

Status: accepted (2026-12-12)

## Context

PORT-11 of the cursor-sdlc-kit synthesis. Their reuse gate blocks a
plan whose new function is a near-clone (fingerprint similarity 60%+)
or whose name matches an existing symbol elsewhere — duplicate helpers
are the most common way a repository rots, and the cheapest moment to
catch them is before any code is written. The kit had the symbol
index (code-intelligence), the plan validation surface (PORT-9 just
added the kind gates there), but no comparison between what a plan
PROPOSES and what already EXISTS.

## Decision

1. **Name-level overlap, warnings, never refusals.** The gate compares
   each task's text (description + acceptance criteria) against the
   code-intelligence symbol index through `searchFeature`. A finding
   fires on an EXACT label match (the plan names an existing symbol
   outright — extend it, or justify the new one) or >= 2 shared
   distinctive tokens (stop words and fragments excluded: one shared
   word like "list" is noise). The cursor kit's own honest limit is
   kept verbatim: structural fingerprinting "cannot find the same
   idea written differently", and only a human can acknowledge a real
   duplicate — so the gate ADVISES ("look first: reuse beats
   rewrite... a human decides") and refuses nothing.

2. **Through `runWithProvider`, the same entry as kit_code_*.**
   disabled/unavailable/refused degrade to an honest "skipped" note,
   never a fabricated verdict and never a validation failure: the gate
   is advisory, and a missing index cannot block a plan.

3. **Deterministic, bounded, deduped.** The query per task is derived
   from the task's own tokens (never a model), the search is bounded
   (limit 10), and findings dedupe per (task, symbol) keeping the
   strongest match. `validate-plan` prints the warnings after the
   story-kind summary and includes them in --json as `nearClone`.

## Consequences

- The planner's attention is pointed at existing symbols BEFORE code
  exists, which is the only moment reuse is cheap.
- The gate is honest about what it cannot do: no AST, no fingerprint
  similarity, no semantic matching — name overlap only. The warning
  text says so.
- A project without code-intelligence configured sees "skipped",
  which is the truthful answer, not a silent pass.
- The gate composes with PORT-9: the kind gates refuse (evidence
  missing), the near-clone gate warns (duplicate risk). Refusals stay
  deterministic and machine-checkable; the judgment call stays with
  the human, matching the cursor kit's `reuse.py ack` rule.
