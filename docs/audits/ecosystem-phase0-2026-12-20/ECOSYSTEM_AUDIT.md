# ECOSYSTEM_AUDIT — Agentic SDLC ecosystem, Phase 0 (agentic-sdlc-kit #366)

> Published copy of the Phase 0 audit for issue #366. Sources marked "outside this repo" are the maintainer's working records (reviews, decision log, sprint report, master backlog); they are cited for traceability and are not reproducible from this repository. GitHub, npm and code evidence is cited by SHA, PR, check run or file line.


Snapshot: 2026-12-20, 03:30–03:50 UTC. Discovery only: nothing was branched, committed, pushed, merged, released, commented on or edited in any repository. No PR code was executed.

Post-snapshot reconciliation (2026-12-20, 19:25 UTC): the snapshot findings below are unchanged; only this note was added. Corrections and changes on default branches since the snapshot are listed in `POST_SNAPSHOT_RECONCILIATION.md`.

Evidence labels used in every artifact in this folder:

- **Verified** — read directly at the commit SHA, PR, check run or file line cited.
- **Inferred** — follows from verified facts but was not tested or run.
- **Unknown** — not established in this pass. Never treated as true.

Earlier evidence this pass builds on (outside this repo): the Dec 17 Phase 0 reconciliation and naming census, the master backlog (maintainer's register of record), the Dec 19 48-hour usability sprint report, and the independent reviewer's records. Raw API snapshots for this pass are kept with those records; the branch-protection snapshot is reproduced in §2.

---

## 1. Answer to the Phase 0 question

**The ecosystem today is a set of individually developed components with partial integration, not one governed platform.** Verified basis:

1. The Kit's completion verdict is not enforced at runtime in Nexum: `src/governance/kit-completion-gate.ts` has no caller outside tests and accepts a caller-supplied `kitVerdict` (nexum `4f3d765`). Kit-workflow binding defaults to off (`mission-policy.ts:151`).
2. No repository consumes agent-memory-kit. Three separate durable stores exist (Kit, agent-memory-kit, Nexum). agent-memory-kit has never been released.
3. Only one host (OpenCode) has a CI-reproduced conformance level above 0, and that trace is driven by a scripted replay model, not a real model.
4. All eight core repositories require **zero** approving reviews on `main`, and admins are not enforced. Every merge on record today was made from the owner account.
5. Mods-hosted TDD keeps its own phase state outside the Kit journal, and Mods can reach only two of the Kit's seven workflows.

What does work end to end (verified, Dec 19 sprint and Kit CI job `opencode-conformance`, `.github/workflows/ci.yml:206` on Kit `3af9163`): a clean TypeScript project runs a Kit bug fix inside the real OpenCode CLI with Red/Green/Refactor evidence, a separate review session, five denied operations refused, and the Kit completion gate.

---

## 2. Repository and commit matrix

Scope note: the plan says "17 canonical repos" but never lists them. The Kit registry (`ecosystem/registry.json`, updated 2026-12-17) lists **24** repositories: 23 `canonical` and 1 `adjacent`. Five of them are trading/finance domain SDKs; under this project's rules they are out of scope unless an SDLC dependency is proven, and none was found (they appear only as Kit *consumers*). That leaves **19 in scope**. The 8 core repositories were read through the GitHub API and code; the other 11 were pinned by SHA only and their registry claims are carried as unverified.

| Repo | Registry role | Default-branch HEAD (`main`) | Depth this pass |
|---|---|---|---|
| agentic-sdlc-kit | sdlc-governance | `3af91632d063965f9a40ca94d31412c793d3c96e` (#368, 2026-12-19 21:02Z) | API + code |
| nexum | agent-harness | `4f3d765aaafb81a45fb095149d1cfc48f2522d64` (#131, 2026-12-20 03:28Z) | API + code |
| agentic-mods | claude-marketplace | `14af128976d198fee6ae10ad3da0028a97ab2bdd` (#48, 03:10Z) | API + code |
| agent-memory-kit | memory-authority | `aa48d4bc9054f8fbeb6a15d64a5e715a8473987d` (#18, 03:02Z) | API + code |
| ci-agent | ci-automation | `0bc96f18a2e320417db7d98096640d28014a7dc4` (#96, 03:02Z) | API + code (light) |
| ollama-sdk | model-adapter-sdk | `9ba551b3fc5531320701731552b3f3245e9852e8` (#194, 03:02Z) | API + code (light) |
| rails-flow-explorer | monorepo (Rails intelligence) | `3fc39042274dca4c26bb35f8430fdc871d97ae9e` (#31) | API |
| agentic-rails-pack | skill-pack | `03e1c348c15b340299fcbc26bb32e109b9849596` (#156) | API |
| npm-release-kit | npm-release-authority | `ccd96d4995226efa92d49efc017fe25e67db4204` | SHA only |
| engineering-workflows | reusable-workflows | `b09dc38270729fbf7ea22c690f997c159213baf4` | SHA only |
| ollama-client | model-adapter-client-ruby | `b6053d2d08bd673a139d5ad4eaa833df9158ebc0` | SHA only |
| agent-runtime | agent-runtime-ruby | `d797bf2f6586844eee67aa003d23886836a4ffd2` | SHA only |
| agentic-runtime | agent-runtime-typescript | `34f1e68e6b74cc0ad1252802108fff70be0d136c` | SHA only |
| local-workbench | workbench | `981ab979377523360a3bc28a3314521c59f3cef9` | SHA only |
| claude-config | config-distribution | `c9ef6c4aad80a8a7ea4fb4003c5ce235206dd521` | SHA only |
| node-agent-skills | skill-pack | `60e7d955d0f3be79ec028a257e28cf95f9bb7dd6` | SHA only |
| react-agent-skills | skill-pack | `aa129728266f7b778692e51f93ad371de93552f5` | SHA only |
| operator-persona-skills | skill-pack | `307b8d0b99022524d0c4f50d08b7cdf5372472ab` | SHA only |
| zai-ci-bridge | adjacent-bridge | `087b8b56ca40abbadf64328b71c1264a5de3a866` | SHA only |
| binance-sdk, coindcx-sdk, dhanhq-sdk, contractful-ts, pine-ts | domain-sdk (out of scope) | `e4f1870`, `d379803`, `f2007f0`, `432f172`, `0b88a0b` | SHA only |

### Branch protection on `main` at snapshot (verified, GitHub API)

| Repo | Required approving reviews | Up-to-date branch | Admins enforced | Required checks |
|---|---|---|---|---|
| agentic-sdlc-kit | 0 | yes | no | 4 |
| nexum | 0 | yes | no | 2 |
| agentic-mods | 0 | yes | no | 3 |
| agent-memory-kit | 0 | yes | no | 4 |
| ci-agent | 0 (ruleset `pull_request(0)` too) | yes | no | 2 |
| ollama-sdk | 0 | yes | no | 8 |
| rails-flow-explorer | 0 | yes | no | 1 |
| agentic-rails-pack | 0 | yes | no | 3 |

Main CI at snapshot (verified, check runs on the HEAD above): Kit 17 success / 3 skipped; Mods 5/1 skipped; agent-memory-kit 4/4; ci-agent 5/4 skipped; ollama-sdk 10/3 skipped; rails-flow-explorer 3/2 skipped; agentic-rails-pack required Ruby jobs pass, non-required `review` failed and `advisory review (Ollama Cloud)` cancelled; **nexum `Build & Test` Node 22 and 24 still in progress** (see §6 for the end-of-task recheck).

---

## 3. Changes since the plan was written (verified)

All merged from the owner account `shubhamtaywade82`. Reviews on record are `COMMENTED` from the same account (the reviewer session shares it), so GitHub holds no `APPROVED` review for any of them; independence is recorded only in the reviewer's records outside GitHub.

| PR | Merged (UTC) | Merge commit | Reviewed head → merged head |
|---|---|---|---|
| Kit #368 (KIT-024..029) | 12-19 21:02 | `3af9163` | `891a748` → `891a748` (tree equal, reviewer records, outside this repo) |
| nexum #130 (TK-03) | 12-20 03:02 | `62ee9f5` | `cd20900` → `78b6256` (main merged in; PR files blob-identical, reviewer records, outside this repo) |
| nexum #132 (TK-04 part) | 03:10 | `93caf1b` | `229bb1e` → `e73c002` (merge-main commit; tree equal, authoring records, outside this repo) |
| nexum #129 (cancel/TRUNCATE race) | 03:19 | `c10646d` | `899826f` → `9348b3d` (later commits are only merges of `main`; compare `5418687...9348b3d` shows no authored commit beyond #130/#132, both reviewed) |
| nexum #131 (ollama-sdk ^1.30.2) | 03:28 | `4f3d765` | `deaeeab` → `c7a49e3` (only merges of `main`: compare shows #129/#130/#132 commits, no new authored commit) |
| Mods #47 (Kit 2.9.0) | 03:02 | `801b1cd` | `d2dbea2` → `d2dbea2` |
| Mods #48 (vendored resync) | 03:10 | `14af128` | `cfd02aa` → `aa8c88a` (only a merge of `main` bringing #47 `d2dbea2`, itself reviewed) |
| agent-memory-kit #18 | 03:02 | `aa48d4b` | `04dd598` → `04dd598` |
| ci-agent #96 | 03:02 | `0bc96f1` | `7059a91` → `7059a91` |
| ollama-sdk #194 | 03:02 | `9ba551b` | `8cf3d60` → `8cf3d60` |

Still open at 03:30Z (verified): Kit #371 "chore: release 2.9.1" (merged at 03:31Z, see §6); agent-memory-kit #16 (head `2ebada5`, unchanged since its review, three blockers open); ollama-sdk #192 TK-11 (head `182a5e6`, `mergeable_state=behind`); agentic-rails-pack #154, #155; rails-flow-explorer drafts #5–#8 (since Dec 6).

---

## 4. Findings by workstream

Severity: **P0** governance bypass or security exposure; **P1** blocks a programme gate; **P2** consistency or debt. Gap IDs refer to `CROSS_REPO_GAP_LEDGER.md`.

### A. Governance authority

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| A1 | Nexum's Kit completion gate is not called by any production path and trusts a caller-supplied verdict. The file's own comment says "TK-04 status: not yet called by the mission coordinator". `kit-orchestration-port.ts`, which imports it, is referenced only by tests. | P0 | Verified | nexum `4f3d765` `src/governance/kit-completion-gate.ts:14,65,79`; refs only in `tests/governance/kit-completion-gate.test.ts`, `tests/multiagent/nexum.port.test.ts` (GAP-001) |
| A2 | Kit-workflow binding is opt-in. `requireKitWorkflow` defaults to `false`; the coordinator checks the Kit journal only when it is `true`. A Kit-bound mission with Kit unreachable and the flag off completes without journal verification (D5 degraded mode). | P0 | Verified (default); Inferred (degraded path, per #132 review) | `src/orchestration/mission/mission-policy.ts:151`, `mission-coordinator.ts:361` (GAP-002) |
| A3 | TK-03 and the two #130 findings are closed: `completeMission` is the single mission completion function, and #132 makes completion refuse unproven missions and keeps Kit-bound single-step missions in the Kit workflow. | — | Verified (code, merge); tests not run here | `mission-completion.ts:49`, only caller `mission-coordinator.ts:1090`; #132 merged `93caf1b` |
| A4 | Other code paths write a `completed` status outside the mission plane (subagent retry loop, strategies, run persistence). Whether any of them completes Kit-governed work is not established; the completion census cannot see a target held in a variable. | P1 | Verified (sites); Unknown (governed or not) | `src/subagents/index.ts:170`, `runtime/strategies/execution-strategy.ts:96`, `runtime/persistence/state-model.ts:207,216` (GAP-003) |
| A5 | Nexum has no package dependency on `@agentic-sdlc-kit/*`; its documented Kit pin is 2.6.0 while the Kit is at 2.9.0. | P1 | Verified | nexum `package.json` (no Kit entry); `docs/nemesis-kit-pin.md:8-9` (`2.6.0`, `a6f5560`) (GAP-004) |
| A6 | Mods tdd-conductor keeps the TDD phase in the Claude Code host store; the Kit decides each transition (`nextTddGatePhase` re-exported from `@agentic-sdlc-kit/core/tdd-gate`), but the Kit journal is not the state of record for Mods-hosted TDD. | P1 | Verified (code); Inferred (no Kit journal write) | Mods `14af128` `mods/tdd-conductor/src/register.tsx:38-52`, `packages/core/src/kit-tdd.ts:1-19` (GAP-005) |
| A7 | Two failure classifiers decide whether a red run is behavioural: Mods `classifyFailure` and the Kit's verification classifier. Whether they agree is unknown. | P2 | Verified (both exist); Unknown (equivalence) | Mods `packages/core/src/tdd.ts:20`; Kit `packages/core/src/verification/classification.ts` (GAP-006) |
| A8 | workflow-conductor drives only `feature-development` and `bug-fix` through the Kit CLI; the Kit's `refactoring`, `regression`, `release`, `review` and `tdd` workflows are unreachable from Mods, and other names return "Unknown workflow". | P1 | Verified | Mods `packages/core/src/kit-bridge.ts:62-65`, `mods/workflow-conductor/src/register.tsx:210`; Kit `workflows/` (7 dirs) (GAP-007, SKILL-019) |
| A9 | The Kit still ships `mods/` (9, incl. `tdd-conductor`, `evidence-gate`) and `plugins/` (7) with the same names as Mods content. ADR-ECO-003 MOD-001 is not complete. | P2 | Verified | Kit `3af9163` `mods/`, `plugins/` (GAP-008) |

### B. Host conformance

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| B1 | Verified levels: OpenCode 3 (scripted model); Claude Code, Codex, Cursor, Antigravity, Gemini CLI, Aider 0. Claude Code still claims 3. | P1 | Verified | Kit `docs/architecture/HOST_CONFORMANCE.md:36-42` |
| B2 | A reusable OpenCode conformance runner and its CI job already exist on Kit main. | — | Verified | `tooling/host-conformance/opencode/run.mjs`; `ci.yml:206-238`; CI runs 50459290499, 50465430786 (Dec 19 sprint report, outside this repo) |
| B3 | No trace has been driven by a real model (LIVE-001 not started; run location undecided). | P1 | Verified (HOST_CONFORMANCE text) | row OpenCode: "No real model has driven this trace" (GAP-009) |
| B4 | Level 4 needs isolated execution, which no host has (Kit #49 open since 2026-11-27). | P2 | Verified | Kit issue #49 (GAP-010) |

### C. Security and trust boundaries

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| C1 | All eight core repos require **0** approving reviews on `main` (branch protection; ci-agent's ruleset also `pull_request(0)`), `enforce_admins=false`. On Dec 17 at 20:55 all eight required 1. When and by whom this changed is unknown (no audit log via REST). | P0 | Verified (now); Unknown (change time/actor) | branch-protection table, audit §2; Dec 17 reconciliation, outside this repo (GAP-011, OPS-014/OPS-015) |
| C2 | nexum auto-merges Dependabot ollama-sdk minor/patch PRs after CI with `contents: write`. This is a merge path with no independent review, outside the standing PR policy. | P1 | Verified | nexum `.github/workflows/sdk-auto-merge.yml:1-30` (GAP-012) |
| C3 | Kit lock signing defects from #352 remain on main: empty `AGENTIC_SDLC_KIT_HOME` makes the key directory relative (KIT-LOCK-2); key-pair creation is not atomic (KIT-LOCK-1); `verify-lock` always demands `--pubkey` (KIT-LOCK-4). | P1 | Verified (code unchanged) | Kit `packages/contracts/src/canonical/keys.ts:5-20`, `packages/cli/src/commands/lock.ts:58-62` (GAP-013) |
| C4 | agent-memory-kit review storage: main is schema 5; `recordReviewDecision` takes the decision and reviewer from the caller; `recall` hard-codes `review_status: 'pending'`. PR #16 (schema 6) has three open blockers: caller self-asserts `accepted` with a constant reviewer, docs claim MEM-018 accepted while D2 is open, and docs say "loopback-only" contrary to D1a. | P1 | Verified (main code; #16 head unchanged since review) | AMK `aa48d4b` `src/storage/sqlite-store.ts:25,577`, `src/adapters/memory-port.ts:78`; reviewer records, outside this repo Dec 19 04:29 (GAP-014) |
| C5 | `.mcp.json` host trust boundary for governed runs (TK-10) is not built. | P1 | Inferred (no ticket progress, no PR) | backlog TK-10 (GAP-015) |
| C6 | An open GitGuardian incident is unclassified. | — | Unknown (not re-read) | maintainer decision log, outside this repo; maintainer classifies |

### D. Workflow consolidation

See A6–A9. Smallest migration that would make the Kit the only authority (Inferred, design input for Phase 1): (1) tdd-conductor reads and writes phase through the Kit (journal or `kit next --json`) instead of `$.store`; (2) one failure classifier, exported by the Kit; (3) map the five unreachable Kit workflows in `KIT_BACKED_WORKFLOWS`, or retire names formally (SKILL-019; retiring is the maintainer's decision); (4) finish MOD-001 so the Kit stops shipping duplicate mods.

### E. Memory

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| E1 | No repository consumes agent-memory-kit. Three durable stores: Kit `packages/core/src/learning/engineering-store.ts`; agent-memory-kit node:sqlite schema 5; Nexum `src/memory/store.ts` on `better-sqlite3`. | P1 | Verified | Kit and Nexum `package.json` (no AMK entry); nexum `package.json:102` (GAP-016) |
| E2 | agent-memory-kit is version 0.1.0 with 0 tags, never released. | P1 | Verified | AMK `package.json:3`; `git ls-remote --tags` empty |
| E3 | Contracts dependency is a caret range (`^2.9.0`), so TK-15's exact pin is not met. | P2 | Verified | AMK `package.json:66` |
| E4 | TK-12 (memory calls Ollama through ollama-sdk) is blocked on TK-11, which is open and behind main. | P1 | Verified | ollama-sdk #192 `mergeable_state=behind` |
| E5 | MEM-018 and MEM-019 definitions are not accepted (D2 open); production SQLite driver undecided (D6). | P1 | Verified (decision log) | backlog Dec 19 tickets |

### F. Lifecycle completeness

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| F1 | Executable, evidenced end to end: Kit bug fix in OpenCode (scripted model). | — | Verified | Dec 19 sprint report (outside this repo) §2 |
| F2 | The Kit defines seven workflows; only feature and fix are reachable from Mods and only fix has a host-level golden trace. | P1 | Verified | Kit `workflows/`; A8 |
| F3 | Most of the plan's activity taxonomy (exploration, spikes, POCs, performance, incidents, operations, retrospectives) has no Kit workflow at all. | P2 | Verified (absence in `workflows/`) | Kit `workflows/` (GAP-017) |

### G. Evaluation and observability

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| G1 | E-01..E-05 exist only as rows in Kit `docs/roadmap/ECOSYSTEM-BACKLOG.md:100-104`, with no status or results. | P1 | Verified | (GAP-018) |
| G2 | Kit issues #46 (benchmark), #48 (measured routing), #49 (isolation) are open since 2026-11-26/27. | P2 | Verified | Kit issues |
| G3 | No published benchmark scores were found. A `benchmarks/fix-corpus` and `docs/benchmarks/SKILL_EFFECTIVENESS.md` exist; their results were not read. | P2 | Verified (files); Unknown (results) | Kit `benchmarks/`, `docs/benchmarks/` |
| G4 | No shared work identity across Kit, Nexum and memory (KIT-023 Proposed). | P1 | Inferred (no implementation found) | backlog KIT-023 |

### H. Packaging and consistency

| # | Finding | Sev | Label | Evidence |
|---|---|---|---|---|
| H1 | (Superseded at close, see §6 and GAP-019.) Kit main was 2 commits ahead of v2.9.0 (#365, #368). Release PR #371 still reads 2.9.1 with only a Bug Fixes line; the `BEGIN_COMMIT_OVERRIDE` in #368 (asking 2.10.0) takes effect only after release-please runs again. | P1 | Verified | compare `4b605fb...3af9163`; #371 body (GAP-019) |
| H2 | The registry and `observed.json` are dated 2026-12-17; observed heads are stale for every core repo (e.g. Mods `ac58b21` vs `14af128`). nexum and agent-memory-kit are `integrationStatus: unverified`. | P2 | Verified | Kit `ecosystem/registry.json`, `ecosystem/observed.json` (GAP-020) |
| H3 | nexum `package.json` version is 2.0.0 and tags stop at v2.0.0; "v2.3" labels are commit labels. | P2 | Verified | nexum `package.json:3`; releases |
| H4 | The ci-agent GitHub Action is pinned at different SHAs by consumers (nexum `e6892ef`, ollama-sdk `a642b82`); ci-agent main is `0bc96f1`. No pin policy is written down. | P2 | Verified (pins); Unknown (impact) | nexum `ai-review.yml:69`; ollama-sdk `ai-*.yml` (GAP-021) |
| H5 | ollama-sdk ships `agent`, `skills`, `mcp`, `opencode`, `tools`, `capabilities` modules against the "model transport only" rule. | P2 | Verified (dirs); Unknown (overlap) | ollama-sdk `src/` (SDK-015) |
| H6 | Three tracking surfaces now exist: the master backlog doc, Kit `docs/roadmap/ECOSYSTEM-BACKLOG.md` (still on main), and the new `[ECO-INT]` GitHub issues. | P2 | Verified | (GAP-022, REG-014) |
| H7 | Mods vendors Kit plugins at v2.9.0 `4b605fb`. The two later Kit commits do not touch the four vendored plugins, so there is no drift today. | — | Verified | Mods `plugins/PROVENANCE.json`; compare touches only `plugins/sdlc-dashboard` |

---

## 5. Unknowns that need more evidence

- Whether any non-mission `completed` site in Nexum completes Kit-governed work (A4).
- When and by whom required reviews were set to 0 (C1).
- Real-model behaviour of any host (LIVE-001).
- Results of `benchmarks/fix-corpus` and the skill-effectiveness doc.
- Capability and integration status of the 11 SHA-only repos; the registry's `verified` labels for them were not re-checked.
- the open GitGuardian incident classification.

## 6. End-of-task recheck

At 03:38–03:40 UTC: Kit #371 was merged as **2.9.1** (03:31Z, `54b7533`) and published to npm (03:37–03:38Z) instead of the 2.10.0 the maintainer asked for on Dec 19; Kit #377 (43-file refactor) was opened during the freeze; nexum main CI turned green. Details in `ECOSYSTEM_ROADMAP.md`, "State at close". Finding H1 is superseded by GAP-019 as updated.
