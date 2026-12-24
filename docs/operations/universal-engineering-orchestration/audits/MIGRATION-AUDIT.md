# Audit: contract and persistence migration (D6-MIGRATION-01)

- Snapshot date: 2026-12-24
- Status: **Audit (read-only)**. Not a behavior audit or acceptance evidence.
- Scope: `agentic-sdlc-kit` origin/main `5a2cf729`.

## Current state

- Contracts use strict Zod schemas with `schemaVersion` on aggregates (RepositoryCatalog, WorkPlan, WorkContext, CrossRepoPlan, etc.).
- D5 added new additive schemas (identity, contract relationship, scope, staleness, workstream, claims, permissions, tasks, outcomes, recovery, capability selection, work projection) without modifying existing strict schemas.
- Existing stored records (work runs, journal) use schemaVersion 1; new fields are additive/optional where possible.
- No migration harness or old-schema fixtures exist yet.

## Migration requirement

- Migrate stored records with explicit provenance.
- Preserve original records and unknown values.
- Test old and current schema versions.
- Test continuation of historical work.
- Avoid automatic evidence or approval promotion.
- Retain read compatibility where required.
- Coordinate Kit release then consumer pin PRs (Mods, AMK).

## Evidence

- `packages/contracts/src/work/*.ts` (schemaVersion literals).
- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` section 6 (WP-D6-MIGRATION-01).
- `audits/CONSUMER-STATE-INVENTORY.md`.
