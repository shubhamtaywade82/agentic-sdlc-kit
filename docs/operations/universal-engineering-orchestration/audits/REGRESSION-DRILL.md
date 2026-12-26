# Audit: D8 regression drill procedure

- Snapshot date: 2026-12-26
- Status: **Documented (procedure)**. Not a behavior audit or acceptance evidence.
- Scope: `agentic-sdlc-kit` origin/main `de426360`.

## Required regression response (acceptance §11.4, plan §8)

When a regression is detected:

1. **Preserve evidence**: record exact revisions, environments, and separate passed/failed/inconclusive/not_run results. Never present a change-scoped run as a complete ecosystem acceptance run.
2. **Name exact affected scope**: identify the smallest affected route, provider, or support declaration. Do not over-restrict.
3. **Mark verification regressed**: update the relevant WP/acceptance record to reflect regression.
4. **Restrict only the smallest affected route/provider/support declaration**: do not fall back to ungoverned behavior.
5. **Preserve active work/artifacts**: do not lose in-progress work.
6. **Do not fall back to ungoverned behavior**: maintain governance even during regression.
7. **Add/update a regression fixture**: capture the regression as a fixture for future prevention.
8. **Restore support only after the complete relevant gate passes**: no partial restoration.

## Regression drill checklist

- [ ] Identify a change that triggers a regression (contract, provider, fixture, or model change).
- [ ] Run the affected suite(s) per the trigger matrix (`audits/TRIGGER-MATRIX.md`).
- [ ] Record results as passed/failed/inconclusive/not_run with exact revisions.
- [ ] Name the exact affected scope and restrict the smallest affected route/provider/support.
- [ ] Preserve active work and artifacts.
- [ ] Add or update a regression fixture.
- [ ] Restore support only after the complete relevant gate passes.

## Current state

- No regression drill has been executed yet.
- This document records the required procedure.
- Regression fixture not yet added.

## Evidence

- `docs/operations/universal-engineering-orchestration/plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md` section 8.
- `docs/operations/universal-engineering-orchestration/audits/TRIGGER-MATRIX.md`.
- `docs/operations/universal-engineering-orchestration/work-packages/WP-D8-REGRESSION-01-REGRESSION-DRILL.md`.
