# Audit: host TDD and workflow conductor state trace (D6-LIFECYCLE-01)

- Snapshot date: 2026-12-24
- Status: **Trace (read-only)**. Not a behavior audit or acceptance evidence.
- Scope: `agentic-mods` origin/main `43f01bb`; Kit origin/main `22c11178`.

## TDD conductor (`mods/tdd-conductor/src/register.tsx`)

- Host store atoms: `gate` (verdict/phase/reason, shape `gate-1`) and `phase` (red/green/refactor/complete/idle).
- Reads test command from `.agentic-mods/tdd.json` (`command` array).
- `publish()` writes `$.store.set('phase', phase)` and updates the `gate` atom.
- Kit decides transitions via `nextTddGatePhase` (re-exported from `@agentic-sdlc-kit/core/tdd-gate`); host stores the resulting phase.
- Kit journal is not the state of record for TDD phase; host store is. This is a second writer for TDD state.

## Workflow conductor (`mods/workflow-conductor/src/register.tsx`)

- Host store atoms: `conductor` (active/workflow/task/stage/status/blockers) and `kitRun` (workflow/featureId).
- Kit owns run state: `kit next`, `kit orchestrate`, `startKitRun` (via `kit-run.ts`). Host stores a cached `kitRun` pointer and presentation state.
- `loadKitRun` reads `kitRun` from host store and validates workflow/featureId.
- `currentKit` calls `kitNext` (authoritative) and falls back to install hint when kit missing.

## Authority split

- Authoritative: Kit work run state (`.ai-kit/` journal, `kit next` output), Kit TDD gate phase decision (`nextTddGatePhase`).
- Presentation-only (host store): `phase`/`gate` atoms (TDD), `conductor`/`kitRun` atoms (workflow). These are caches/views and must not become a second writer.
- Risk: host TDD phase can diverge from Kit journal; host `kitRun` pointer can go stale. No reconciliation path exists today.

## Migration requirement (WP-D6-LIFECYCLE-01)

- Separate host presentation state from authoritative Kit work state.
- Migrate consumers to read Kit authority; host state becomes non-authoritative view.
- Preserve historical continuation (existing `kitRun` pointers and TDD phase).
- Test rollback: reverting host code must not restore a competing writer.

## Evidence

- `agentic-mods` origin/main `43f01bb`: `mods/tdd-conductor/src/register.tsx`, `mods/workflow-conductor/src/register.tsx`, `mods/workflow-conductor/src/kit-run.ts`.
- `agentic-sdlc-kit` origin/main `22c11178`: `packages/core/src/work/tdd-gate` (nextTddGatePhase), `packages/core/src/workflows/evidence-binding.ts`.
- `audits/agentic-mods.md`.
