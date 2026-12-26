# Audit: D6 lifecycle single-writer migration plan

- Snapshot date: 2026-12-26
- Status: **Read-only migration plan.** Not a behavior audit, acceptance evidence, or support declaration.
- Scope: `agentic-sdlc-kit` `e80d882032144c1cfaadabf1b51338b7debf2103`; `agentic-mods` `cbf5cc8bb60d96f8b559130c008ca65f6015e0a4`.

## Current authority split

- Kit owns run state, evidence, journal, completion verdict, policy, and TDD transition decisions.
- Mods workflow conductor keeps only `workflow` and `featureId` as a `StoredKitRun` pointer; `kitRun` is validated before use and `currentKit` calls `kit next` as authority.
- Mods TDD conductor stores `phase` and `gate` in host atoms. `nextTddGatePhase` comes from Kit, but the stored phase is host state and can diverge from Kit's journal.
- Kit `WorkProjection` and `assertSingleWriter` exist and are tested, but have no runtime consumer.

## Migration plan

1. Label every host-owned TDD field as presentation/cache in code and state.
2. Add a reconciliation path that refreshes host TDD phase from Kit's recorded TDD decision or refuses to proceed when it cannot be verified.
3. Preserve historical continuation for existing `kitRun` pointers and TDD phase values.
4. Add rollback tests proving host code revert does not restore a competing writer.
5. Only then update `WP-D6-LIFECYCLE-01-SINGLE-WRITER.md` from "Implemented (Kit side)" to a migration-complete state.

## Remaining blockers

- No Kit-owned TDD phase state exists today; migration must either add one or explicitly define host phase as cache.
- No runtime consumer of `assertSingleWriter` exists today.
- No reconciliation or rollback evidence exists today.