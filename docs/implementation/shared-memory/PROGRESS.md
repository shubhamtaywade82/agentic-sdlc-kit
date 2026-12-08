# Shared Memory Platform — implementation ledger

**Baseline commit:** `77db5617d89bf6b1748738be92661166a5c77812` (branch `ccr-2f2daef6-ydd4g8`, identical to `main`)
**Current milestone:** M0 — architecture freeze (SMP-001–005). **Gate not met.** Blocked on maintainer decisions DR-1 to DR-5 (see `SMP-001-baseline-audit.md` §9). D1 and D2 are fixed locally (`b2fa410`, `f74dd7e`) and not pushed.
**Last updated:** 2026-12-08

`tasks.json` is the bundle's original and is unchanged. This ledger is the authoritative status record.

## Task status

| Task              | Status      | Summary                                                                                                                                                                                                 | Evidence                    |
| ----------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| SMP-001           | done        | Baseline audit at `77db561`. `pnpm run verify` exit 0. 41 surfaces tagged. Defects D1–D5 reproduced; functional gap D6 (no product producer for the fast loop); conflicts C1–C7; plan corrections P1–P6 | `SMP-001-baseline-audit.md` |
| SMP-002           | done        | Parity inventory from fetched upstream `claude-mem` 17.2.6. 45 rows; 52 of 75 SMP tasks linked. Validated: unique IDs, every task reference resolves                                                    | `parity-matrix.json`        |
| SMP-003           | blocked     | ADR reconciliation needs maintainer acceptance (ADR status is a maintainer action). Decisions needed: DR-2 (embeddings amendment), DR-4 (canonical identity), DR-5 (package boundary)                   | audit §9                    |
| SMP-004           | blocked     | Depends on SMP-003. Needs DR-1 (driver and Node floor) and DR-5                                                                                                                                         | audit §9                    |
| SMP-005           | blocked     | Depends on SMP-004. Prototype disposition inputs gathered (audit §8): source is in the upload zip; repo checkout is README only                                                                         | audit §8                    |
| SMP-006 – SMP-075 | not-started | Not begun. M1 must not start until M0 gate passes                                                                                                                                                       | —                           |

## Milestone gate M0

| Gate condition                                            | Met?                                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| No duplicate memory authority                             | Not yet decided. Plan selects `EngineeringMemoryEntry`; D4 and ADR-0025 status need acceptance |
| Package import direction approved                         | No. DR-5 open                                                                                  |
| Existing CLSE and knowledge sharing constraints preserved | Yes, at baseline. Verified by tests (`core` 940, `cli` 650) and graduation-gate evidence       |

## Changed files (this ledger's commit)

- `docs/implementation/shared-memory/README.md` (bundle, unmodified copy)
- `docs/implementation/shared-memory/IMPLEMENTATION_PLAN.md` (bundle, unmodified copy)
- `docs/implementation/shared-memory/AGENT_EXECUTION_PROMPT.md` (bundle, unmodified copy)
- `docs/implementation/shared-memory/tasks.json` (bundle, unmodified copy)
- `docs/implementation/shared-memory/SMP-001-baseline-audit.md` (new)
- `docs/implementation/shared-memory/parity-matrix.json` (new)
- `docs/implementation/shared-memory/PROGRESS.md` (new)

No product code, `package.json`, `pnpm-lock.yaml`, ADR, or CI file changed.

## Commands run and results

| Command                                                                                              | Exit   | Note                                                                                                                     |
| ---------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| `pnpm install --frozen-lockfile`                                                                     | 0      |                                                                                                                          |
| `pnpm run verify`                                                                                    | 0      | architecture OK; milestones OK (28); build, lint, typecheck OK; 2,356 tests passed, 4 skipped (226 files); tooling 97/97 |
| Probes D1–D6 (scratch project, built CLI)                                                            | —      | Reproduced D1, D2, D3, D4, D5 and D6's absence. Output in audit §5 and §10                                               |
| `kit mcp` `tools/list` over stdio                                                                    | 0      | 23 tools, 0 memory tools                                                                                                 |
| `kit knowledge export --dry-run --namespace tooling`                                                 | 0      | "0 exportable, 1 kept local"                                                                                             |
| `curl` of upstream `package.json`, `README.md`, `docs/api.md`, `docs/native-harness-integrations.md` | 200 ×4 | upstream `claude-mem` 17.2.6; engines `^20.19.0 \|\| >=22.12.0`, bun `>=1.2.16`                                          |
| Matrix validation script (scratch)                                                                   | —      | 45 rows, 0 errors                                                                                                        |

## Defect fixes (D1 and D2, approved)

Verification after `f74dd7e`: `pnpm run verify` exit 0. Architecture OK; milestones OK (28); build, lint and typecheck OK. Tests: core 950 passed (1 skipped), cli 659 passed (3 skipped), contracts 370, testing 34, claude-code-adapter 23, mod-sdk 22, model-router 40, run-observer 20, sdlc-guard 96, secret-guard 161; tooling 97/97.

Changed files: `packages/cli/src/commands/{learning,evolve,memory}.ts` and their tests; `packages/core/src/learning/{memory-store,experience-collector}.ts` and new tests; new `packages/core/src/learning/store-file.ts`; `packages/contracts/src/learning/{memory,experience}.ts` (envelope schemas).

| Defect | Commit    | Result                                                                                                                                                                                                 | Evidence                                                                                                                                                                                             |
| ------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1     | `b2fa410` | `migrate-memory --dry-run` and `evolve --dry-run` make zero filesystem mutations. The migrate preview names the destination and every lossy field.                                                     | RED: 2 new snapshot tests failed on the old code (canonical file and `memory.json` created). The existing evolve test that asserted a dry-run write now runs the real path.                          |
| D2     | `f74dd7e` | A missing file is an empty store. Invalid JSON, schema violations and unreadable paths are errors that name the file and are never overwritten. `evolve` refuses to replace an unreadable memory file. | RED: 16 tests failed (10 core, 6 CLI). Round-trip test confirms `evolve` output is read back by `kit memory`. Covers `ExperienceCollector` too, which had the same swallow (not in the audit table). |

## Migration and compatibility notes

- No data was migrated and no store was written by this task. Probes ran in a scratch directory.
- Probing D1 wrote a canonical file in the scratch project, not in the repo or any user state.
- Public CLI and MCP contracts unchanged. 23 MCP tools, 35 CLI commands, as before.
- D1: `--dry-run` on `migrate-memory` and `evolve` writes nothing. The existing evolve test that asserted a dry-run write now runs the real path. Its assertion is kept.
- D2: `kit memory` and `kit evolve` exit 1, not 0, on a corrupt or schema-invalid `memory.json` or `experiences.json`. `kit learning migrate-memory` requires `schemaVersion: 1` and an `entries` array. A corrupt input is never rewritten.
- Core API: `MemoryStore.loadFromDisk` and `ExperienceCollector.loadFromDisk` return `Result<number>`, not `number`. All callers are in this monorepo and are updated.

## Security and privacy review (SMP-001 and SMP-002)

- Upstream content was read from public raw URLs. No credentials were used. Upstream text was treated as data.
- The `agent-memory-kit` zip was extracted to session scratch and not executed. Its dependency and schema were read as text only.
- No secrets, tokens or personal data were written to the repo or to any artifact.
- Parity rows marked `out-of-scope` (hosted cloud sync, TeamBrain, hosted metering) are excluded by plan §4, not by assumption.

## Risks and unresolved decisions

| ID    | Risk or decision                                                                              | Blocks           |
| ----- | --------------------------------------------------------------------------------------------- | ---------------- |
| DR-1  | Node floor (22, not 20.11) and SQLite driver choice. Native dependency needs approval         | SMP-004, SMP-012 |
| DR-2  | ADR-0025 excludes embeddings. Plan needs an amendment for vector parity                       | SMP-003, SMP-039 |
| DR-3  | Legacy and experience files ignore `KIT_STATE_DIR` (D3)                                       | SMP-017          |
| DR-4  | Canonical scope identity: migration writes literal `scopeId: "project"` (D4). Contract change | SMP-007, SMP-011 |
| DR-5  | Package boundary: CLI allow-list and checker change                                           | SMP-004          |
| DR-6  | Worker model; confirm no Bun                                                                  | SMP-025          |
| DR-7  | Media opt-in default and `observationsDays: 0` semantics                                      | SMP-060, SMP-063 |
| DR-8  | M2 host scope; OpenClaw and Grok Bot have no Kit ID                                           | SMP-021–023      |
| DR-9  | Exact prompt capture default (proposed: off)                                                  | SMP-009, SMP-058 |
| DR-10 | Which workflow records experiences (D6)                                                       | SMP-016 input    |

Defects D1, D2 and D4 break existing SMP-016 acceptance and get their own RED→GREEN fix commits, separate from M0. D1 and D2 are done (see "Defect fixes"). D3 and D4 remain. They are blocked by DR-3 and DR-4.

Open risks exposed by D1 and D2:

- `evolve` still replaces a readable `memory.json` with the current distillation instead of merging. That behavior predates this work. Decision needed: merge or replace.
- `experiences.json` has no product producer (D6). The D2 schema check covers seeded and test data only until DR-10 is decided.
- A legacy `memory.json` without `schemaVersion: 1` is now rejected. The kit has always written that envelope, so no existing kit output is affected.

## Next task IDs and blockers

- **Next:** SMP-003 once the maintainer confirms DR-2, DR-4 and DR-5. Then SMP-004 (needs DR-1, DR-5). Then SMP-005.
- **Blocker for M0 gate:** acceptance of ADRs. The plan requires accepted ADRs, and status is a maintainer action. I have not changed any ADR status.
- **Pending your approval:** push of `b2fa410` and `f74dd7e` to `ccr-2f2daef6-ydd4g8`. AGENTS.md §4 requires explicit approval for any push. No PR, merge or release.
- **Pending your confirmation:** DR-1 to DR-5 as recommended in the maintainer review. Those recommendations are not treated as approved until you confirm them.
- **Not started:** D3 (DR-3), D4 (DR-4), D6 (DR-10), M0 gate close, then M1.
