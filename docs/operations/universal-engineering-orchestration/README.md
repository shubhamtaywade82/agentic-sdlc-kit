# Universal Engineering Orchestration — Operations

This directory holds the **current evidence** for the programme: audits, work packages, gate decisions, coverage declarations, acceptance runs, and the prompt pack. The **target design** lives separately in the [architecture directory](../../architecture/universal-engineering-orchestration/README.md) and changes only when an architectural decision changes.

Start with [CURRENT_STATUS.md](CURRENT_STATUS.md) for the roadmap position, and with the [architecture README](../../architecture/universal-engineering-orchestration/README.md) for the rules that govern every record here.

## Layout

| Path                | Contents                                                                                         | Current state                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CURRENT_STATUS.md` | Links to the current evidence and the roadmap position                                           | Maintained                                                                                                                                                                                                 |
| `audits/`           | Repository state snapshots, the D0 overview, consumer and state inventory, containment decisions | D0 in progress                                                                                                                                                                                             |
| `work-packages/`    | One record per bounded work package, with a template                                             | WP-D3, WP-D4-AE03, WP-D4-AE04 and WP-D4-AE05 in verification; WP-D3-WRK-01-EXISTING-WORK-RECORD, WP-D3-WRK-02-BASELINE-FAILURES, WP-D4-AE06 and WP-D4-CI-EVIDENCE verified; WP-D4-BOUNDED-SCENARIOS active |
| `prompts/`          | One file per prompt, plus an index                                                               | 20 prompts, none run to completion                                                                                                                                                                         |
| `plans/`            | Programme plans that are not work-package records or acceptance evidence                         | [D5–D8 cross-repository programme plan](plans/D5-D8-CROSS-REPOSITORY-PROGRAMME.md)                                                                                                                         |
| `gate-decisions/`   | One record per roadmap gate decision                                                             | Five recorded: `D0-2026-12-21.md`, `D0-2026-12-21-revised.md`, `D0-2026-12-22.md`, `D0-2026-12-23.md` (governing D0 record), `D3-2026-12-23.md`                                                            |
| `coverage/`         | One support declaration per lifecycle activity                                                   | None recorded; nothing advertised                                                                                                                                                                          |
| `acceptance/`       | Sanitized acceptance-run summaries                                                               | Twenty-seven runs; `AR-0001` is `not_run`, `AR-0010`, `AR-0020`, `AR-0025`, `AR-0026` and `AR-0027` are `passed`, the rest `partial`                                                                       |

## Rules for records in this directory

1. Commit only sanitized, reviewable summaries. Store large logs, complete test output, and repository archives in the CI artifact or evidence store.
2. Never commit credentials or tokens, secret-bearing command output, production payloads, unredacted private context, disposable nested Git repositories, or a developer's real dirty worktree as a fixture.
3. Keep architecture documents out of this directory. Do not rewrite them with task status.
4. Update `CURRENT_STATUS.md` to point at new evidence; do not let it declare progress that the records do not show.
5. Acceptance fixtures and harness code live in the repository's test tree under `fixtures/universal-engineering-orchestration/`, not here.
