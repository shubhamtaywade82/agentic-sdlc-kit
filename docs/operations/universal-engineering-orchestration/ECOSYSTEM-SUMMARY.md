# Agentic SDLC Ecosystem — Implementation Summary

- Date: 2026-12-25
- Canonical owner: `agentic-sdlc-kit`
- Scope: Universal Engineering Orchestration (UEO) programme, stages D0–D6 (preview), across `agentic-sdlc-kit`, `agentic-mods`, `agent-memory-kit`, `agentic-runtime`.

This document summarizes the implementation work completed across the ecosystem. It is a review snapshot, not a support declaration. Nothing is advertised beyond **Designed**.

## 1. Repository roles

| Repository             | Role                                                                                                                                                                                                   | Evidence                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `agentic-sdlc-kit`     | Canonical owner of work contracts, orchestration, policy, evidence, acceptance fixtures, CLI.                                                                                                          | `ecosystem/registry.json` (`agentic-sdlc-kit`), audits/agentic-sdlc-kit.md |
| `agentic-mods`         | Claude Code host adapter and genuine Kit consumer. Pins Kit `v2.15.0` (`644c4e30…`); depends on `@agentic-sdlc-kit/contracts` + `@agentic-sdlc-kit/core` `2.15.0`; vendored-sync proves byte equality. | audits/agentic-mods.md, plugins/PROVENANCE.json                            |
| `agent-memory-kit`     | Memory/knowledge provider implementing Kit `MemoryPort` (`AgentMemoryPort`). No release/tag; integration not built.                                                                                    | audits/agent-memory-kit.md, src/adapters/memory-port.ts                    |
| `agentic-runtime` (TS) | Agent runtime with its own orchestration/policy/approvals. No Kit dependency. Excluded from D5 by default.                                                                                             | audits/agentic-runtime.md, audits/AGENTIC-RUNTIME-ROLE-DECISION.md         |
| `agent-runtime` (Ruby) | Distinct Ruby runtime; no Kit reference. Naming hazard only.                                                                                                                                           | audits/agent-runtime.md                                                    |

## 2. Stage status

| Stage                                    | State                                          | Basis                                                                                                                                        |
| ---------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| D0 (audit and fixture selection)         | Preview restrictions                           | D0 gate decisions recorded (2026-12-21: repeat; 2026-12-23: proceed with preview restrictions).                                              |
| D1 (minimum contracts and authority)     | Design recorded                                | ADR-0055: no new contract schema in D1.                                                                                                      |
| D2 (read-only explanation)               | In progress                                    | AE-01 partial (`AR-0004`).                                                                                                                   |
| D3 (governed defect repair)              | Preview restrictions                           | AE-02 fully passed (`AR-0020`, 16/16). D3 gate decision recorded.                                                                            |
| D4 (bounded scenarios and adapters)      | Preview restrictions (closed)                  | AE-03 (`AR-0025`), AE-04 (`AR-0026`), AE-05 (`AR-0027`), AE-06 (`AR-0010`) all passed in fixture scope. D4 gate decision recorded (PR #516). |
| D5 (cross-repository coordination)       | Preview restrictions (closed)                  | All D5 contract/core slices merged; AE-07 harness passes 16/16 (`AR-0028`). D5 gate decision recorded (PR #538).                             |
| D6 (consolidation, portability, support) | In progress (records + partial implementation) | WP records and audits in place for all six D6 packages; LIFECYCLE-01 and ROUTING-01 have Kit-side contracts merged.                          |

No stage exit gate has been fully met. Nothing is beyond **Designed**.

## 3. D4 deliverables

- Refreshed audits for all four repos at current `origin/main` heads.
- Reconciled WP-D4 records and `CURRENT_STATUS.md` with `AR-0010`/`AR-0025`–`AR-0027`.
- Corrected `ecosystem/registry.json` + regenerated `observed.json` (removed non-consumers, fixed Runtime/AMK status, recorded Mods provenance pin).
- `audits/AE07-FIXTURE-CONTRACT.md` — selected Kit→Mods pair, contract/provenance evidence, fixture shape, knowledge providers, exclusions.
- `gate-decisions/D4-2026-12-24.md` — proceed with preview restrictions.

## 4. D5 deliverables

All implemented as separate, merged PRs (each with contracts + core + tests):

| Slice            | Deliverable                                                                                            | PR   |
| ---------------- | ------------------------------------------------------------------------------------------------------ | ---- |
| D5-CAT-01        | Stable repository/component identity (repo id, path, base commit, tree fingerprint, revision evidence) | #523 |
| D5-CAT-02        | Revision-bound contract relationship (producer→consumer) with evidence                                 | #525 |
| D5-CAT-03        | Evidence-based scope classes (candidate/supported/affected/excluded/unknown)                           | #526 |
| D5-CAT-04        | Stale catalog detection (HEAD/tree/dirty)                                                              | #527 |
| D5-PLN-01        | Component workstreams + dependency edges; replan on new consumer                                       | #528 |
| D5-PLN-02        | Contract and integration claims (integration requires integration evidence)                            | #529 |
| D5-POL-01        | Independent per-repository permissions, path scopes, credential classes                                | #530 |
| D5-EXE-01        | Bounded component tasks with dependency ordering + stale-precondition refusal                          | #532 |
| D5-OUT-01        | Per-component + aggregate outcomes (partial on any unresolved)                                         | #533 |
| D5-REC-01        | Cross-workstream recovery (checkpoint reconciliation, replan)                                          | #534 |
| D5-SKP-01        | Granular capability selection (unrelated packs/agents excluded; persona advisory)                      | #535 |
| AE-07 harness    | 16/16 assertions pass against two isolated repos                                                       | #537 |
| AR-0028          | Acceptance run record (AE-07 passed)                                                                   | #538 |
| D5 gate decision | Proceed with preview restrictions                                                                      | #538 |

Pre-D5 decisions recorded: runtime role (excluded), skill provider (advisory persona), AMK readiness (optional, live unverified), release authorization (consumer pins need authorised release).

## 5. D6 deliverables (so far)

| Slice                                                  | Deliverable                                                                  | PR       |
| ------------------------------------------------------ | ---------------------------------------------------------------------------- | -------- |
| WP-D6-LIFECYCLE-01 (record + audit)                    | Host-state trace; authority split documented                                 | #540     |
| WP-D6-LIFECYCLE-01 (Kit side)                          | WorkProjection/SingleWriterAssertion contracts + assertSingleWriter          | #542     |
| WP-D6-LIFECYCLE-01 (Mods side)                         | Host TDD/workflow conductor state marked presentation-only (`source: 'kit'`) | Mods #61 |
| WP-D6-ROUTING-01 (Kit side)                            | RoutingComparison metrics + evaluateRoutingComparison                        | #547     |
| WP-D6-MIGRATION-01 (record + audit)                    | Migration audit; WP record                                                   | #544     |
| WP-D6-PORTABILITY-01/HARDENING-01/SUPPORT-01 (records) | WP records + audit                                                           | #545     |

Remaining D6: migration fixtures, portability/hardening tests, support promotion, deeper Mods migration (removing host writes, reconciling with Kit journal), routing comparison harness with labeled fixtures.

## 6. Key invariants maintained

- No atomic cross-repository delivery; aggregate stays partial on any unresolved component.
- One central WP record per cross-repo slice; per-repo PRs reference it.
- Canonical docs live once in Kit; other repos get integration pointers only.
- No support inflation: nothing beyond **Designed**.
- Evidence and authority separate: skill packs/personas/memory/hosts supply knowledge/UX only.
- Existing developer work preserved in all repos (never reset/stashed/cleaned).
- No `Co-Authored-By` lines; commit only on approval; `--admin` merge only for macOS runner-capacity failures with Ubuntu green.

## 7. Acceptance runs

Latest: `AR-0028` (AE-07, passed, 16/16). Next free ID: `AR-0029`.

## 8. What remains

- D6 implementation: migration fixtures, portability/hardening tests, support promotion, deeper Mods migration, routing comparison harness.
- D7: selective lifecycle expansion (demand-driven, one activity).
- D8: continuous evaluation (trigger matrix, regression drill, reports).

Nothing is advertised beyond **Designed**. No support declared.
