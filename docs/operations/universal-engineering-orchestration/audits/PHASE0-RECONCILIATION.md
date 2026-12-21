# Reconciliation with the Phase 0 audit

- Date: 2026-12-21
- Compared: this directory's first-stage audit with `docs/audits/ecosystem-phase0-2026-12-20/` on `main` (the published Phase 0 audit for issue #366)
- Method: reading both records. No repository was changed and no code was run for this comparison.
- Status: the Phase 0 audit is the more thorough record. Where the two differ, the Phase 0 audit is followed.

## 1. What each record covers

| Question         | Phase 0 audit                                                      | This directory's audit                                                                |
| ---------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Snapshot         | 2026-12-20, 03:30 to 03:50 UTC                                     | 2026-12-20, later the same day                                                        |
| Repositories     | 24 registered, 19 in scope, 8 read in depth                        | 24, state only                                                                        |
| What is recorded | Default-branch HEAD, code read where marked, findings with gap IDs | Working branch, commit, uncommitted entries and pointer status of each local checkout |
| Code behaviour   | Yes, for the 8 core repositories                                   | No. One trace of consumers and state in `nexum` only                                  |

The two records answer different questions and do not conflict on facts. A commit differs between them when a repository moved after the Phase 0 snapshot, or when this directory records a working branch rather than the default branch.

## 2. Corrections this comparison makes to the records here

| Record here                                                                                                                   | Correction                                                                                                                                                                                                  | Phase 0 evidence                       |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| README section 4.1 lists five domain SDK repositories as participants with a pointer                                          | The Phase 0 audit treats `binance-sdk`, `coindcx-sdk`, `dhanhq-sdk`, `contractful-ts` and `pine-ts` as out of scope unless a software-lifecycle dependency is proven, and found none. They need no pointer. | `ECOSYSTEM_AUDIT.md` section 2         |
| `WP-D1-CONTRACT-FOUNDATION.md` says the removed `WorkId` schema has to be compared with the `work` contracts of ADR-0052 only | Shared work identity is also an open item in the register (KIT-023). Any identity schema must be compared with that item as well.                                                                           | `ECOSYSTEM_AUDIT.md` G4                |
| README section 19.1 lists "reconcile with active pull request #379" as the next action                                        | Done by this record. Pull request #379 carried the Phase 0 audit and was merged on 2026-12-20.                                                                                                              | This document                          |
| Pointer records treat `nexum` as a possible execution provider and `agent-memory-kit` as a possible memory provider           | Both roles are further from being real than the pointer records say. See section 3.                                                                                                                         | `ECOSYSTEM_AUDIT.md` A1, A2, A5 and E1 |

## 3. Phase 0 findings that bear on the UEO design

| Design assumption in the UEO documents                        | What the Phase 0 audit found                                                                                                                                                                                | Gap                       |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `nexum` executes governed work and the Kit decides completion | The completion gate in `nexum` is called by no production path and trusts a verdict supplied by its caller. Binding to the Kit is off by default. `nexum` has no package dependency on the Kit's contracts. | GAP-001, GAP-002, GAP-004 |
| `agentic-mods` presents the workflow to the host              | The TDD phase stays in the host's own store, and only two of the Kit's seven workflows can be reached from it.                                                                                              | GAP-005, GAP-007          |
| `agent-memory-kit` supplies durable memory                    | No repository consumes it, and it has never been released. Three separate durable stores exist.                                                                                                             | GAP-016                   |
| Completion needs an authority other than the author           | All eight core repositories require no approving review on `main`.                                                                                                                                          | GAP-011                   |
| Evaluation decides when a stage is accepted                   | The five evaluation items exist only as rows with no status and no results.                                                                                                                                 | GAP-018                   |
| Work has one identity across components                       | No shared work identity exists.                                                                                                                                                                             | KIT-023 (proposed)        |

## 4. Where `main` has moved since the Phase 0 audit

- `kit work route` and its work kinds, maturity levels and verification profiles (ADR-0052) are on `main`. This is the first implementation of request classification in the Kit, and the UEO documents were not compared with it when they were written.
- `kit work readonly start` and `kit work readonly verify` are proposed in pull request #399. They address two of the fourteen assertions of the read-only explanation scenario, in part, and none of the others.
- The read-only explanation scenario is the first scenario of the vertical slice in issue #374. The Phase 0 roadmap lists entry criteria for that slice that are still missing.

## 5. What remains open

1. Decide whether the five domain SDK repositories keep a pointer. Removing them follows the Phase 0 audit.
2. Compare each UEO document with ADR-0052 and record where the design should adopt what is implemented.
3. Complete the first-stage audit for `agentic-mods`, `agentic-runtime` and `agent-memory-kit`, using the Phase 0 findings as the starting point.
4. Select a repository for the read-only explanation scenario.
5. Assign register IDs to the work packages here, so that they do not form a separate tracking surface.
