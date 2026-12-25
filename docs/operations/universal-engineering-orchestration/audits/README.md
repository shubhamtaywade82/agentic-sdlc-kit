# Audits

Audit records for the Universal Engineering Orchestration programme. Every record here describes what was observed, not what the programme assumes.

## Files

| File                                | What it contains                                                                                                                                                                                                           | What it does not contain                                                               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `D0-CONSOLIDATED.md`                | Read-only overview of participating repositories: revision, dirty state, pointer presence, candidate audit leads, active pull requests, risks                                                                              | Verified behavior, support claims                                                      |
| `CONSUMER-STATE-INVENTORY.md`       | Traced consumers, state writes, checkpoints, retry and recovery paths, where they have been traced                                                                                                                         | Repositories that have not been traced yet (currently every repository except `nexum`) |
| `CONTAINMENT-DECISIONS.md`          | Containment posture, active-pull-request reconciliation, and what must be preserved                                                                                                                                        | Authorization to change a repository                                                   |
| `PHASE0-RECONCILIATION.md`          | What changes when this audit is compared with the Phase 0 audit on `main`, and what that audit found about the design assumptions                                                                                          | A new audit of any repository                                                          |
| `ADR0052-RECONCILIATION.md`         | What the work intake that landed on `main` (ADR-0052, `kit work route`, `kit work readonly`) already implements of the design, where the six removed schemas now stand, and what the design documents must say differently | A new audit of any repository; acceptance evidence                                     |
| `<repository>.md`                   | One source-control state snapshot per repository: branch, commit, dirty entries, pointer status                                                                                                                            | Execution paths, consumers, acceptance evidence                                        |
| `AE07-FIXTURE-CONTRACT.md`          | Selected AE-07 producer/consumer pair, contract and provenance evidence, fixture shape, knowledge providers, exclusions, and unresolved limitations                                                                        | Behavior audit, acceptance evidence, implementation claims                             |
| `AE07-SKILL-PROVIDER-DECISION.md`   | Recorded decision on AE-07 skill/knowledge providers: one domain pack plus one knowledge provider; operator-persona-skills advisory only                                                                                   | Behavior audit, acceptance evidence, implementation claims                             |
| `AMK-READINESS-DECISION.md`         | Recorded decision that AMK remains an optional knowledge provider with a test double; live integration unverified pending release and trust-boundary work                                                                  | Behavior audit, acceptance evidence, implementation claims                             |
| `RELEASE-AUTHORIZATION-DECISION.md` | Recorded decision that consumer pin changes require a separately authorised Kit release; D5 fixtures run on isolated copies                                                                                                | Behavior audit, acceptance evidence, implementation claims                             |
| `HOST-STATE-TRACE.md` | Host TDD/workflow conductor state trace: atoms, authority split, migration requirement | Behavior audit, acceptance evidence, implementation claims |
| `ROUTING-COMPARISON-AUDIT.md` | Routing comparison audit: existing router surfaces, comparison requirement, current state | Behavior audit, acceptance evidence, implementation claims |
| `MIGRATION-AUDIT.md` | Contract and persistence migration audit: current state, migration requirement | Behavior audit, acceptance evidence, implementation claims |
| `D6-REMAINING-SLICES.md` | D6 remaining slices audit: portability, hardening, support promotion | Behavior audit, acceptance evidence, implementation claims |
| `AGENTIC-RUNTIME-ROLE-DECISION.md`  | Recorded decision that agentic-runtime is excluded from D5 by default, with basis and consequences                                                                                                                         | Behavior audit, acceptance evidence, implementation claims                             |
| `TEMPLATE.md`                       | Starting layout for a full repository audit                                                                                                                                                                                | —                                                                                      |

Salvaged on 2026-12-24 from the unmerged branch `docs/universal-engineering-orchestration`: file-level sections for `agentic-mods`, `agentic-runtime` and `agent-memory-kit` in `CONSUMER-STATE-INVENTORY.md`, and file-level inspection sections in `agentic-mods.md` and `agentic-runtime.md`. Per gate D0-2026-12-23 these are inspections, not counted traces.

## Rules

1. A snapshot is **Unaudited** until the paths it lists as not inspected have been traced.
2. Record the branch, commit, and uncommitted changes that were observed, and never reset, stash, clean, or commit another repository's work to produce a record.
3. Separate active pull requests from default-branch behavior.
4. Store bulky artifacts, complete logs, and anything secret-bearing in the CI artifact store, not here.
