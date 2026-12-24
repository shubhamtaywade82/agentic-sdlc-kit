# D0 Consolidated Audit — Universal Engineering Orchestration

- Date: 2026-12-20
- Stage: D0 (audit current behavior and select fixtures)
- Auditor: subagent (read-only)
- Canonical owner: `agentic-sdlc-kit`
- Method: Read-only inspection of source-control state, file presence, untracked integration pointers, active pull requests, and keyword search across participating repositories. No source files were modified. All "implemented" claims are avoided; statuses reflect inspection only.

## 1. Scope

Participating repositories per `ECOSYSTEM_MIGRATION_MAP.md`:

nexum, agentic-mods, agent-memory-kit, ci-agent, agentic-rails-pack, node-agent-skills, react-agent-skills, rails-flow-explorer, engineering-workflows, npm-release-kit, agentic-runtime, claude-config, local-workbench, agentic-sdlc-kit.

## 2. Per-repository state

| Repository            | Path                                         | Branch                                   | Commit SHA                               | Dirty entries               | AGENTS.md             | UEO pointer                                                      | UEO-related artifacts / code (observed)                                                               | Key entry points                                       |
| --------------------- | -------------------------------------------- | ---------------------------------------- | ---------------------------------------- | --------------------------- | --------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| nexum                 | agent-harnesses/nexum                        | fix/nex-016-benchmark-guard-exit         | 40f8c234b785852bfc6888b92fa9b2b069ddae53 | 4 (1 modified, 3 untracked) | yes                   | yes (AGENTS.md + docs/integrations/)                             | `src/domains/agentic-sdlc-kit/adapter.ts` (typed Kit client/adapter); `src/tools/sdlc-tools.ts`       | `npm run dev`, `npm run serve`, `npm test`             |
| agentic-mods          | developer-integrations/agentic-mods          | chore/neutral-spec-references            | 6baccf38a5f17d34991b2b3a2b68ddc9eb3caa3a | 9                           | no (AGENTS.md absent) | yes (docs/integrations/ only)                                    | Host-adapter references in `packages/core/src/trace.ts`, `verification.ts`; `mods/trace`              | `pnpm check`, `pnpm build`, `pnpm validate`            |
| agent-memory-kit      | developer-integrations/agent-memory-kit      | docs/mem-018-security-matrix             | 60f93f2744dbce035d51ce47bddbcd9896620c12 | 3                           | yes                   | yes                                                              | `docs/PROTOTYPE_AUDIT.md` (example host adapter); architecture docs                                   | `npm test`, `npm run build`                            |
| ci-agent              | ci-automation/ci-agent                       | chore/neutral-cli-strings                | 1650e328788408ec514d72e2cd10242def06a4fe | 8                           | no                    | yes (docs/integrations/ only)                                    | packages/core/github/cli; action bundle                                                               | `npm test`, `npm run build`, `npm run verify`          |
| agentic-rails-pack    | developer-integrations/agentic-rails-pack    | feat/rspec-migration                     | 0b2b8f83efa555ec30abcfcb9048d811fe3de6a3 | 2                           | yes                   | yes                                                              | `skills/rails-host-adapters/`, `router/ROUTING.md`, host-adapter triggers                             | Ruby gem; `rspec`/bin tooling (not npm)                |
| node-agent-skills     | agent-skills/node-agent-skills               | main                                     | 60e7d955d0f3be79ec028a257e28cf95f9bb7dd6 | 2                           | yes                   | yes                                                              | skill packs, `adapters/`, routing evals                                                               | `npm test`, `npm run validate`, `npm run eval:routing` |
| react-agent-skills    | agent-skills/react-agent-skills              | main                                     | aa129728266f7b778692e51f93ad371de93552f5 | 2                           | yes                   | yes                                                              | skill packs, `patterns/`, benchmarks                                                                  | `npm test`, `npm run validate`                         |
| rails-flow-explorer   | developer-integrations/rails-flow-explorer   | main                                     | aa020760824206d81b05394f156d837fa13dcd8e | 2                           | yes                   | yes                                                              | packages server/web, flow intelligence                                                                | `pnpm test`, `pnpm build`                              |
| engineering-workflows | engineering-foundation/engineering-workflows | main                                     | b09dc38270729fbf7ea22c690f997c159213baf4 | 2                           | yes                   | yes                                                              | `scripts/`, docs                                                                                      | shell scripts (no package.json observed)               |
| npm-release-kit       | engineering-foundation/npm-release-kit       | main                                     | ccd96d4995226efa92d49efc017fe25e67db4204 | 2                           | yes                   | yes                                                              | `bin/`, `src/`, `schemas/`                                                                            | `npm test`, `npm run check`                            |
| agentic-runtime       | agent-harnesses/agentic-runtime              | main                                     | 34f1e68e6b74cc0ad1252802108fff70be0d136c | 1                           | yes                   | yes (docs/integrations/ only)                                    | `src/`, `test/`, `dist/`                                                                              | `pnpm test`, `pnpm build`                              |
| claude-config         | developer-integrations/claude-config         | feat/cd04-skills-alignment               | c9ef6c4aad80a8a7ea4fb4003c5ce235206dd521 | 1                           | yes                   | yes                                                              | `skills/`, `global-skills/`, `ai-workspace/`                                                          | shell install/sync scripts                             |
| local-workbench       | developer-integrations/local-workbench       | main                                     | 981ab979377523360a3bc28a3314521c59f3cef9 | 1                           | yes                   | yes                                                              | Next.js app, `prisma/`, `examples/`                                                                   | `bun test`, `npm run build`                            |
| agentic-sdlc-kit      | engineering-foundation/agentic-sdlc-kit      | docs/universal-engineering-orchestration | e41080eba6d9a333895e3341c7d0b6a7d0f49dc2 | 0                           | yes                   | Partial (UEO section in AGENTS.md; no `docs/integrations/` file) | Canonical UEO docs under `docs/architecture/...` and `docs/operations/...`; `packages/*`, `plugins/*` | `pnpm verify`, `pnpm test`                             |

Notes:

- "Dirty entries" counts include the shared untracked `docs/integrations/universal-engineering-orchestration.md` pointer (and in some repos modified `AGENTS.md`) plus other pre-existing developer changes. These must be preserved; none were reverted.
- UEO integration pointer files are currently marked **Unaudited** in every repository.
- Per-repository state snapshots (`audits/<repository>.md`) were refreshed on 2026-12-20 after this table was first written and now cover 24 repositories, including ones not listed in the table above. Where a snapshot and this table differ, the snapshot is the more recent observation; neither is a behavior audit.
- The snapshot for `agentic-sdlc-kit` records the commit that was HEAD when the snapshot was taken. It predates the commit that stores the snapshot itself.
- Compared with the Phase 0 audit on `main` on 2026-12-21. Where the two records differ, the Phase 0 audit is followed. See [PHASE0-RECONCILIATION.md](PHASE0-RECONCILIATION.md).

## 3. Candidate audit leads

1. **nexum execution adapter** — Claimed role: execution runtime/delegation/sandboxing/recovery. Evidence inspected: `src/domains/agentic-sdlc-kit/adapter.ts` is a typed, deny-by-default client to the Kit CLI, not a generic UEO execution adapter. It proves a Kit-specific bridge exists; it does not by itself prove governed execution-runtime interoperability with UEO work packages. Status: **partially evidenced; needs deeper contract/execution-path audit.** Branch trace (2026-12-21, `audits/nexum.md`): the adapter is constructed in `src/cli/mission-cli.ts` only for `--kit`-bound missions; `src/governance/kit-completion-gate.ts` is imported by no file in `src` (only its own unit test imports it), so the mission completion path does not call it, which matches `audits/PHASE0-RECONCILIATION.md`.
2. **agentic-mods host adapter** — Claimed role: host integration, controls, interaction, approval presentation. Evidence inspected: host-adapter terminology appears in `packages/core/src/trace.ts` and `verification.ts`, plus `mods/trace`. No single "host adapter" implementation was identified as a UEO host adapter. Status: **terminology present; concrete adapter boundary unverified.** Branch trace (2026-12-21, `audits/agentic-mods.md`, at commit `6baccf3`; deeper traces 2026-12-22): there is no single host-adapter component; the code is thin per-mod adapters to Claude Code's event API; the TDD phase lives in the host store (`$.store`); only two of the Kit's seven workflows are reachable from Mods. No source file imports `@agentic-sdlc-kit/*` at `6baccf3`; at header commit `10fb352`, `packages/core/src/kit-tdd.ts:10,18` imports `@agentic-sdlc-kit/core/tdd-gate` and `packages/core/package.json:13-14` declares the Kit packages.
3. **agentic-runtime** — Migration map lists role as "Undetermined pending audit." No UEO-specific code found beyond the integration pointer. Status: **unverified; overlap with nexum/kit unassessed.** Branch trace (2026-12-22, `audits/agentic-runtime.md`): in-memory state only; no `@agentic-sdlc-kit/*` import and no Kit CLI call; no package dependency on nexum in either direction.
4. **claude-config / local-workbench** — Roles "Undetermined pending audit." Only configuration/workbench artifacts observed. Status: **unverified.**

## 4. UEO/orchestration/workflow-related code and docs (search results)

- Phrase "universal engineering orchestration" appears only in UEO canonical docs, per-repo `docs/integrations/universal-engineering-orchestration.md` pointers, AGENTS.md additions, and skill-pack routing manifests (agentic-rails-pack, node/react-agent-skills).
- No repository outside the kit contains a "work package", "AE-0", or "D0" implementation artifact beyond docs. All such state is canonical in `agentic-sdlc-kit`.
- Several repos carry untracked `docs/integrations/` UEO pointers (status Unaudited), indicating preparation but not implementation.

## 5. Active pull requests (observed)

| Repository          | Open PRs (sample)                          |
| ------------------- | ------------------------------------------ |
| agentic-mods        | #51 (tdd-conductor write verdict)          |
| agent-memory-kit    | #16 (durable review_decisions)             |
| agentic-rails-pack  | #157, #155, #154                           |
| node-agent-skills   | #62                                        |
| react-agent-skills  | #34                                        |
| rails-flow-explorer | #8,#7,#6,#5 (draft spikes)                 |
| npm-release-kit     | #14,#13,#7                                 |
| agentic-sdlc-kit    | #379 (Phase 0 ecosystem audit), #378, #377 |
| others              | none returned / not queried in detail      |

PRs were listed, not reviewed for code content. Active-PR separation requirement remains open.

Merged since listing (checked with `gh` on 2026-12-24): #377, #378 and #379 were all merged on 2026-12-20. #379 is reconciled in `audits/PHASE0-RECONCILIATION.md`.

## 6. Key findings

1. All 23 non-canonical repositories in the ecosystem registry carry a UEO integration pointer of some form; none has implementation evidence beyond documentation and (in nexum) a Kit-specific adapter.
2. Per-repo audit docs exist. `agentic-mods`, `agentic-runtime` and `agent-memory-kit` have file-level inspection sections (file level, per gate D0-2026-12-23; branch traces not counted); `nexum` is partially traced; the other per-repo docs are recorded as Unaudited (state snapshots only).
3. Dirty working trees are widespread and include unrelated developer changes; must be preserved.
4. Candidate leads (nexum execution adapter, agentic-mods host adapter) are at most partially evidenced; no governed interoperability proof found.
5. D0 exit evidence is partial: only `nexum` is traced for consumers and state, and the runnable fixture has an acceptance run (`AR-0004`: 8 passed, 0 failed, 6 not_run).

## 6.1 D0 audit progress (2026-12-21)

- `agentic-mods`: host adapter for Claude Code not confirmed (candidate lead) as the integration surface. TDD phase and completion remain in the host store. Only two of the Kit's seven workflows are reachable from it (count as recorded on the branch; not re-checked). Duplicate mods remain. Audit record: `audits/agentic-mods.md`.
- `agentic-runtime`: role still undetermined. It has its own orchestration module; overlap with `nexum` is unverified. Audit record: `audits/agentic-runtime.md`.
- `AE-01` repository selected: `agentic-sdlc-kit` at `9e26fa8`. Rationale: `audits/AE01-SELECTION.md`.
- `agent-memory-kit`: role confirmed as the intended memory provider, but not consumable today (no release, no consumer, three open blockers on review storage). Audit record: `audits/agent-memory-kit.md`.
- File-level inspection added on 2026-12-22 (recorded on the unmerged branch `docs/universal-engineering-orchestration`; file level, per gate D0-2026-12-23; branch traces not counted) for `agentic-mods` (state writes, consumers, approval flow, TDD and workflow conductor lifecycles; `audits/agentic-mods.md`), `agentic-runtime` (in-memory state only; external consumers as recorded on the branch; overlap with nexum unverified; `audits/agentic-runtime.md`) and `agent-memory-kit` (SQLite storage, identity migration, transactional recovery; no consumers found in the workspace, unverified). The consumer and state inventory carries file-level sections for all three. `gate-decisions/D0-2026-12-23.md`, the governing D0 record, counts these as file-level inspections only and was not revised.
- D0 gate decision recorded: `gate-decisions/D0-2026-12-21.md` records "repeat the stage after correction", because the fixture is not runnable and only one repository has been traced deeply. `gate-decisions/D0-2026-12-23.md` (the governing D0 record) records "proceed with preview restrictions" after `AR-0004` to `AR-0007`.
- The audit has been compared with the Phase 0 audit. See `audits/PHASE0-RECONCILIATION.md`.

## 7. Risks

- Treating integration-pointer files or AGENTS.md edits as implementation evidence would overstate support.
- Untracked `docs/integrations/` files and modified AGENTS.md files could be accidentally overwritten during later work.
- Active PRs (especially #379 Phase 0 ecosystem audit) may supersede or duplicate this consolidated audit; reconcile before proceeding.
- Dirty trees prevent clean baseline runs without stashing (prohibited).
- nexum and agentic-mods on non-main branches; their PRs/branches may contain relevant unmerged work not inspected.

## 8. Next actions (D0)

1. Done, see §10.3: reconciled with PR #379 (Phase 0 ecosystem audit) to avoid duplicate/conflicting audit records.
2. Deepen audit of nexum `src/domains/agentic-sdlc-kit/adapter.ts` execution paths; the agentic-mods host-adapter boundary is still unverified after the 2026-12-22 traces. Produce source-linked evidence.
3. Establish consumer/state inventory and runnable fixtures for the first read-only slice (AE-01).
4. Keep all repos in read-only/audit mode; no implementation until D0 exit evidence is recorded.
5. Preserve all existing dirty changes; do not stash or clean.

## 9. Unverified / not run

- No builds, tests, or runtime checks were executed.
- Active PR code content was not reviewed.
- Component internals beyond keyword search were not fully inspected.
- No assessment of `agentic-runtime`, `claude-config`, or `local-workbench` beyond file presence.
- Dirty-entry counts may include generated artifacts; not classified.

## 10. D0 consumer/state + active-PR reconciliation (2026-12-20)

### 10.1 Nexum adapter consumers (source-linked)

- `src/cli/mission-cli.ts` imports `SdlcKitAdapter`/`SdlcKitCommand`; bridges to mission-plane `KitPort`; adapter mounted only for `--kit feature:<ID>`/`fix:<ID>` bound runs; unavailable Kit => `external-unavailable`.
- `src/orchestration/mission/verification.ts` is the structural twin (`KitPort`/`KitOutcome`), no direct import, mirror-sync tested.
- `src/tools/sdlc-tools.ts` consumers: adapter (shared path R-06), `src/tools/packs/sdlc-pack.ts`, `src/evolution/mutation/verification-profile.ts`, tests.
- See `CONSUMER-STATE-INVENTORY.md` for full state/checkpoint/retry/recovery paths.

### 10.2 State writes/checkpoints/retry/recovery (nexum)

- Durable ownership: `ExecutionEventStore` (runs jsonl), `SessionStore`, `CheckpointStore` (atomic tmp+rename), `MissionCheckpointStore` (`.nexum/missions/<id>/checkpoint.json`, terminal immutable I7, resume with orphan tracking).
- Adapter retries timed-out invocation once then `timeout` failure + blocker; fail-closed JSON parse; journal gate required for `mission.completed`; T8 tamper => abort + escalation.
- Additional retry paths: subagent retry runner, evolution runtime backoff, Commander `retry` action.

### 10.3 Active PRs (reconciled)

- agentic-sdlc-kit: #379 (Phase 0 ecosystem audit, overlaps D0), #378 (work intake router, ADR-0052), #377 (file splits).
- nexum: no open PRs.
- See `CONTAINMENT-DECISIONS.md` active-PR reconciliation notes. PR #379 may supersede/duplicate this consolidated audit; reconcile before disposition. No source modified. Checked 2026-12-24 with `gh`: #379 is merged and reconciled in `PHASE0-RECONCILIATION.md`; #378 and #377 are also merged (2026-12-20).
