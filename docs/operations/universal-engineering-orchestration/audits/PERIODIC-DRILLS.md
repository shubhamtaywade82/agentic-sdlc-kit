# Audit: D8 periodic drills procedure

- Snapshot date: 2026-12-26
- Status: **Documented (procedure)**. Not a behavior audit or acceptance evidence.
- Scope: `agentic-sdlc-kit` origin/main `724e9860`.

## Required periodic drills (plan §8)

### Recovery/rollback drills
- Periodic verification of recovery and rollback procedures.
- Test that completed component effects are never repeated blindly.
- Test that uncertain external effects block retry.
- Verify resume only safe remaining work.
- Test replan when new consumer appears.

### Backup/restore drills
- Periodic verification of backup and restore procedures.
- Test that stored work remains readable and continuable as declared.
- Verify no data loss on restore.

### Catalog/capability staleness check
- Periodic check that catalog and capability registry are current.
- Use `detectCatalogStaleness` (D5-CAT-04) to detect drift.
- Report stale catalogs as limitations, not silently refresh.

### Memory lesson review
- Review proposed memory lessons (link evidence, applicability, counterexamples).
- Memory never edits policy automatically.
- Proposed lessons require review before adoption.

## Current state

- No periodic drills have been executed yet.
- This document records the required procedure.
- Catalog/capability staleness check not yet automated.

## Evidence

- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` section 8.
- `docs/operations/universal-engineering-orchestration/audits/TRIGGER-MATRIX.md`.
- `docs/operations/universal-engineering-orchestration/audits/REGRESSION-DRILL.md`.
- `docs/operations/universal-engineering-orchestration/work-packages/WP-D8-DRILLS-01-PERIODIC-DRILLS.md`.
- `packages/core/src/work/stale-catalog.ts` (detectCatalogStaleness).
