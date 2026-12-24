# Audit: routing comparison (D6-ROUTING-01)

- Snapshot date: 2026-12-24
- Status: **Audit (read-only)**. Not a behavior audit or acceptance evidence.
- Scope: `agentic-sdlc-kit` origin/main `22b4209c`.

## Existing router surfaces

- `packages/core/src/work/classify.ts` — `classifyWork`: deterministic classifier producing work kinds, maturity, verification profile.
- `packages/core/src/work/route.ts` — `routeWork`: assembles a `WorkRoute` (advice; authorizes nothing).
- `packages/core/src/work/recipes.ts` + `recipes/*.ts` — one recipe per work kind.
- `packages/core/src/work/capabilities/select.ts` — `selectSkills`: skill selection from pack manifests.
- `packages/core/src/work/capabilities/*.ts` — Kit/ecosystem capability registry with unavailable reporting.

## Comparison requirement

- Run existing and candidate shared routers against identical versioned, labeled fixtures.
- Metrics: candidate recall, selection quality, prohibited selections, context size, latency, fallback correctness.
- Shadow decisions do no writes, credentials, or external effects.
- Migrate consumers before deprecating; test continuation, stored records, rollback.
- Only one lifecycle writer at any time.

## Current state

- No comparison harness or labeled fixture set exists yet.
- No candidate shared router has been selected; the existing router remains authoritative.
- Deprecation is not authorized until comparison evidence and migration are proven.

## Evidence

- `packages/core/src/work/classify.ts`, `route.ts`, `recipes.ts`, `capabilities/select.ts`.
- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` section 6.
- `docs/operations/universal-engineering-orchestration/work-packages/WP-D6-ROUTING-01-ROUTING-COMPARISON.md`.
