# CROSS_REPO_GAP_LEDGER — Phase 0 (agentic-sdlc-kit #366)

> Published copy of the Phase 0 audit for issue #366. Sources marked "outside this repo" are the maintainer's working records (reviews, decision log, sprint report, master backlog); they are cited for traceability and are not reproducible from this repository. GitHub, npm and code evidence is cited by SHA, PR, check run or file line.


Snapshot 2026-12-20 03:30–03:50 UTC. GAP IDs are ledger IDs for this audit; each points at the Master Task Register ID that owns the work. No register ID is renamed, renumbered or dropped. New register IDs are proposed only where the register has no owner for the gap, and are marked **Proposed** (not approved).

Labels: **Verified**, **Inferred**, **Unknown**. Severity: P0 governance bypass or security exposure; P1 blocks a gate; P2 consistency or debt.

## 1. Gaps

| GAP | Sev | Label | Gap | Reproduction / evidence | Proposed correction | Acceptance criteria | Register ID(s) | GitHub issue |
|---|---|---|---|---|---|---|---|---|
| GAP-001 | P0 | Verified | Nexum's Kit completion gate is uncalled and trusts a caller-supplied verdict | nexum `4f3d765`: `git grep -n kit-completion-gate 4f3d765 -- src` → no match; the only importer is `tests/governance/kit-completion-gate.test.ts` (the snapshot's `kit-orchestration-port.ts` reference did not reproduce; see POST_SNAPSHOT_RECONCILIATION.md §1); `kit-completion-gate.ts:14,65,79` | Kit issues a verifiable verdict (TK-01, TK-02); Nexum's single completion function calls the gate with that verdict only (TK-04) | Census test fails on any completion path that skips the gate; a caller-made "approved" without a Kit journal entry is refused; each hash mismatch refused | TK-01, TK-02, TK-04, ECO-002 (D3 renames) | nexum #133 (partly stale, see §2) |
| GAP-002 | P0 | Verified / Inferred | Kit binding is opt-in; Kit-bound mission with Kit unreachable and flag off completes without journal verification | `mission-policy.ts:151` default `false`; `mission-coordinator.ts:361`; #132 review note "degraded mode (D5)" | Mode comes from trusted Kit or task config (D5); unreachable Kit fails closed for Kit-bound missions | Adversarial test: Kit-bound mission, Kit unreachable → not completed; repo config asking warn is ignored | TK-04, D5, enforce/warn source | nexum #133, #134 |
| GAP-003 | P1 | Verified (sites) / Unknown (governed) | Non-mission `completed` writers and the census's blind spot for variable targets | `subagents/index.ts:170`, `strategies/execution-strategy.ts:96`, `persistence/state-model.ts:207,216`; Dec 18 census listed rpc and durable-queue paths | Path census per execution path with a test ID each | Census table committed with test IDs; one denial reproducible per path | TK-03 (census), TK-04 leftovers | nexum #134 |
| GAP-004 | P1 | Verified | Nexum does not depend on the Kit package; doc pin is Kit 2.6.0 | nexum `package.json`; `docs/nemesis-kit-pin.md:8-9` | Re-pin to a released Kit; contracts types imported, not copied | `@agentic-sdlc-kit/contracts` exact pin in `package.json`; gate types imported | NEX-015, NEX-007 | — |
| GAP-005 | P1 | Verified / Inferred | Mods tdd-conductor holds TDD phase outside the Kit journal | Mods `14af128` `tdd-conductor/src/register.tsx:38-52` | Read and write phase through the Kit (journal or `kit next --json`) | Conductor test asserts Kit is the source of phase; no `$.store` phase write | SKILL-016 (follow-up) | Mods #49 |
| GAP-006 | P2 | Verified / Unknown | Two test-failure classifiers | Mods `packages/core/src/tdd.ts:20`; Kit `packages/core/src/verification/classification.ts` | Kit exports one classifier; Mods re-exports it | Golden fixtures give the same verdict; Mods `tdd.ts` removed | **KIT-030 (Proposed)** | Mods #49 |
| GAP-007 | P1 | Verified | Mods reaches only 2 of 7 Kit workflows | Mods `kit-bridge.ts:62-65`; `workflow-conductor/src/register.tsx:210` | Per workflow: map or formally retire (retiring is the maintainer's decision) | Test per kept workflow proves Kit delegation; test per retired name proves the retirement message | SKILL-019 | Mods #49 |
| GAP-008 | P2 | Verified | Kit still ships `mods/` (9) and `plugins/` (7) duplicating Mods names | Kit `3af9163` `mods/`, `plugins/` | Finish MOD-001 under ADR-ECO-003 | Kit `mods/` removed or marked migration-only with a check | MOD-001, NOW-006, CROSS-013 | Kit #372 |
| GAP-009 | P1 | Verified | No host trace driven by a real model | `HOST_CONFORMANCE.md:41` | LIVE-001 run (location is the maintainer's choice) | One real-model run of the OpenCode golden task with stored trace | LIVE-001, CROSS-016 | Kit #370 |
| GAP-010 | P1 | Verified | Six hosts at verified level 0; Claude Code claims 3 | `HOST_CONFORMANCE.md:36-42` | Runner per host (ECO-004 for Claude Code first) | Verified level computed from CI artifacts; no claim above evidence | KIT-005, CROSS-016, ECO-004 (D3), TK-05, TK-06 | Kit #370 |
| GAP-011 | P0 | Verified / Unknown (who, when) | 0 required approving reviews on `main` in all 8 core repos; admins not enforced; was 1 on Dec 17 20:55 | branch-protection table, audit §2; `gh api repos/<r>/rules/branches/main` | Maintainer decision: required review count and admin bypass (OPS-015) | Protection read back shows the decided values in all 8 repos | OPS-014, OPS-015 | — |
| GAP-012 | P1 | Verified | nexum auto-merges Dependabot ollama-sdk minor/patch PRs with no review | nexum `.github/workflows/sdk-auto-merge.yml` | Keep or remove is the maintainer's call; if kept, record it as a delegated rule | Workflow removed, or written exception in the PR policy | **OPS-016 (Proposed)** | — |
| GAP-013 | P1 | Verified | Kit lock signing defects still on main | `keys.ts:5-20` (KIT-LOCK-1, -2), `lock.ts:58-62` (KIT-LOCK-4) | Fix test-first as triaged Dec 19 | Red tests from the Dec 19 triage pass | KIT-LOCK-1..7 | — |
| GAP-014 | P1 | Verified | Review decisions are caller-asserted; `recall` returns `pending`; #16 has 3 blockers | AMK `sqlite-store.ts:25,577`; `memory-port.ts:78`; #16 review | Close the 3 blockers on #16 after D2 | Reviewer identity not caller-set; docs do not claim MEM-018 accepted before D2; no "loopback-only" claim against D1a | TK-08, MEM-018 (#16's "MEM-022" = alias, see §3) | AMK #19 |
| GAP-015 | P1 | Inferred | `.mcp.json` host trust boundary in governed runs not built | no PR; TK-10 not started | TK-10 after TK-07 and D5 | Repo `.mcp.json` cannot drop read-only, swap `apiKeyEnv` or override command/args/NODE_OPTIONS | TK-10 | AMK #19 (misplaced: TK-10 is Kit work) |
| GAP-016 | P1 | Verified | No consumer of agent-memory-kit; three stores | Kit and nexum `package.json`; nexum `better-sqlite3` | Adapters after MEM-018/019 pass on AMK main | TK-16 and TK-17 merged; legacy store retired (TK-18, maintainer-approved migration note) | MEM-009, NEX-006, KIT-012, TK-16..18 | AMK #19, Kit #373 |
| GAP-017 | P2 | Verified | Most of the plan's activity taxonomy has no Kit workflow | Kit `workflows/` | Phase 1 design decides which become recipes | Design artifact lists each activity → recipe or "not governed" | new design scope; FACTORY-* | Kit #367 |
| GAP-018 | P1 | Verified | E-01..E-05 have no status or results | Kit `docs/roadmap/ECOSYSTEM-BACKLOG.md:100-104` | Benchmark first (Kit #46) | Reproducible scores published | CROSS-010, CROSS-017, KIT-007, FACTORY-009 | Kit #376 |
| GAP-019 | P1 | Verified | Kit released 2.9.1 (patch) for #368, whose changes are minor by real compatibility; the 2.10.0 override was never applied | #371 merged 03:31Z `54b7533`; npm 2.9.1 published 03:37–03:38Z; compare `4b605fb...3af9163` | Maintainer decides: 2.10.0 follow-up release with the `task.baseline` note, or a written exception | CHANGELOG/release notes state the `task.baseline` compatibility change; next release version follows real compatibility | KIT-024..029 | — |
| GAP-020 | P2 | Verified | Registry and `observed.json` stale since 12-17 | `ecosystem/observed.json` heads vs §2 of audit | REG-016 scheduled drift job | Scheduled job fails visibly when stale | REG-013, REG-016 | — |
| GAP-021 | P2 | Verified / Unknown | ci-agent Action pinned at different SHAs | nexum `ai-review.yml:69` `e6892ef`; ollama-sdk `a642b82`; ci-agent main `0bc96f1` | Written pin policy (release tag SHA) | Every consumer pins a released ci-agent SHA; Dependabot or check keeps it current | **CI-034 (Proposed)**; related CI-031 | — |
| GAP-022 | P2 | Verified | Three tracking surfaces | master backlog doc; Kit `ECOSYSTEM-BACKLOG.md`; `[ECO-INT]` issues | One backlog of record; issues link register IDs | Kit file marked pointer; each `[ECO-INT]` issue names its register IDs | REG-014 | all `[ECO-INT]` |
| GAP-023 | P2 | Verified | ollama-sdk carries agent/skills/mcp/opencode modules against "transport only" | ollama-sdk `src/` | SDK-015 read-only scope check | Written decision per module | SDK-015 | — |
| GAP-024 | P1 | Verified | TK-11 (#192) open and behind main; blocks TK-12 | ollama-sdk #192 | Update branch, re-check, review | Merged with both settings separate (maintainer decision Dec 19) | TK-11, TK-12 | — |
| GAP-025 | P2 | Verified | Nexum version 2.0.0 while v2.3.x labels used | nexum `package.json:3` | Version and tag decision | `package.json`, tags and CHANGELOG agree | (Dec 14 discrepancy; no ID) → **NEX-019 (Proposed)** | — |

## 2. New GitHub issues mapped to register IDs

| Issue | Title (short) | Register IDs it covers | Duplicate / overlap | State vs live repo |
|---|---|---|---|---|
| Kit #366 | Phase 0 audit | REG-001, REG-005, REG-007, REG-013, CROSS-013; Dec 17 Phase 0 annex | Overlaps the Dec 17 Phase 0 reconciliation (this pass extends it) | This task |
| Kit #367 | Phase 1 design, 13 artifacts | CROSS-004, KIT-016, KIT-023, FACTORY-001.., R1–R18 roadmap doc | Overlaps the existing roadmap doc "Nemesis SDLC ecosystem: architecture and roadmap" | Not started |
| Kit #369 | Gate 0 | TK-03 (done), TK-04 (partial), TK-01, TK-02, ECO-002 | Duplicates the Dec 19 TK ticket list | Body lists TK-03 and both #130 defects as open; both closed by #130/#132 |
| Kit #370 | Gate 1 | KIT-005, CROSS-016, ECO-004, TK-05, TK-06, LIVE-001 | Duplicates TK-05/TK-06 | Says the OpenCode runner + CI job are still to build; they exist (`ci.yml:206`); describes #363 as raising no level, which was true for #363, but #365 (merged 12-19 15:31Z) then set OpenCode to verified 3 (scripted model) |
| Kit #372 | Gate 2 | SKILL-016, SKILL-019, NOW-006, MOD-001, CROSS-013 | — | Lists Mods #47/#48 and AMK #18 to land; all merged 03:02–03:10Z |
| Kit #373 | Gates 3–4 | MEM-018, MEM-019, TK-07..18, MEM-009, NEX-006, KIT-012, SKILL-021 (enforcement) | Duplicates TK-07..18 | Calls #16 a rebase; #16 has 3 review blockers |
| Kit #374 | Six-scenario slice | FACTORY-003, CROSS-005, KIT-023 | — | Not started |
| Kit #375 | Production readiness | KIT-007 (#49), CROSS-006, CROSS-014, KIT-023, OPS-* | — | Not started |
| Kit #376 | Evaluation | CROSS-010, CROSS-017, KIT-007, FACTORY-009, E-01..E-05, Kit #46/#48 | Overlaps Kit #46, #48 | Not started |
| nexum #133 | TK-04 | TK-04 | Exact duplicate of TK-04 | Both defects it lists are fixed by #132 (`93caf1b`); remaining TK-04 work (uncalled gate, caller verdict, D5 degraded mode, census variable target) is not in its body |
| nexum #134 | Alternate paths | TK-03 census, TK-04 leftovers, NEX-018 (CI flake; #129 likely closes it, Inferred) | Overlaps #133 | #129 merged `c10646d`; #130 merged |
| Mods #49 | Conductor migration | SKILL-016, SKILL-019 | — | Lists #47/#48 to land with it; both merged. Conductors already call Kit functions (RP-02); remaining gap is state of record and 5 unreachable workflows |
| Mods #50 | Capability descriptors | SKILL-021, CROSS-004 (descriptor contract) | Overlaps Mods #43 capability manifests | Depends on a CapabilityDescriptor contract that does not exist yet |
| AMK #19 | Gate 3 memory | TK-08, TK-09, TK-13..15, MEM-018, MEM-019, TK-10 | Duplicates TK-08..15 | Puts TK-10 (Kit work) in agent-memory-kit; calls #16 a rebase |
| AMK #20 | Memory descriptor + floor | CROSS-004, TK-15 | — | Says coordinate #18; #18 merged. Floor is a caret range, not TK-15's exact pin |

## 3. Duplicates and aliases (IDs kept, not merged)

- **"MEM-022"** appears only in agent-memory-kit #16's body (and AMK #19). It is not in the register. It is the same work as **TK-08** / MEM-018 R4 (DM-9 durable review storage). Kept as an alias, not a new ID.
- **ECO-002, ECO-004** (review labels) clash with Kit ADR-ECO-002/004; renaming waits on **D3**.
- The pasted P0-bundle plan's D2/D3/D5/D6 labels became **KIT-024..029**; they are not the maintainer's decisions **D2–D6**. The programme plan audited here uses no D-labels.
- E-01..E-05 (Kit `ECOSYSTEM-BACKLOG.md`) ≈ CROSS-010/CROSS-017/KIT-007; mapping pending REG-014.

## 4. Maintainer decisions these gaps wait on

D2 (MEM-018/019 §5), D3 (ECO-002/004 IDs), D5 (completion mode source), D6 (SQLite driver), OPS-015 (admin bypass; now also the 0-review setting), enforce/warn source, REG-015, SDK-016, SKILL-021, SKILL-019 retirements, LIVE-001 location, the open GitGuardian incident, and the four proposed IDs above (KIT-030, OPS-016, CI-034, NEX-019).
