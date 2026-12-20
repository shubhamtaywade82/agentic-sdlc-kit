# ECOSYSTEM_ROADMAP — Phase 0 (agentic-sdlc-kit #366)

> Published copy of the Phase 0 audit for issue #366. Sources marked "outside this repo" are the maintainer's working records (reviews, decision log, sprint report, master backlog); they are cited for traceability and are not reproducible from this repository. GitHub, npm and code evidence is cited by SHA, PR, check run or file line.


Snapshot 2026-12-20. Status of every item: **Proposed**. The ecosystem is under the maintainer's "verify and plan only" freeze (Dec 18); nothing below starts without the maintainer lifting it per item. This roadmap re-orders the programme plan's phases around what the live repos show, and uses the register IDs as the units of work. No durations are given: the plan's "~20 weeks" has no evidence behind it.

## Gate model

A gate passes only when every listed criterion is verified at a recorded SHA, required CI is green, an independent review is on record, and nothing changed after review. A gate cannot pass while the evidence gate can approve work despite failed or stale verification (maintainer principle).

## R0 — Decisions (maintainer only; no code)

| Decision | Unblocks |
|---|---|
| OPS-015 and required review count (now 0 everywhere, GAP-011) | every later gate's "independent review" criterion |
| OPS-016 (Proposed): keep or remove nexum SDK auto-merge (GAP-012) | R1 |
| D3: register IDs for ECO-002/ECO-004 | TK-01, TK-05 |
| D5: source of completion enforce/warn mode | TK-01, TK-04, TK-10 |
| D2: accept MEM-018/019 §5 into ADR-ECO-009 | TK-07 onward |
| D6: production SQLite driver for agent-memory-kit | TK-13 |
| SKILL-019: which Mods workflows to map or retire | R3 |
| SKILL-021: whether capability manifests act as security policy | R4 capability enforcement |
| LIVE-001: where a real-model run happens (and model budget) | R2 |
| REG-014: one backlog of record; `[ECO-INT]` issues as views (GAP-022) | tracking hygiene |

## R1 — Gate 0: no governed work completes outside the Kit (P0)

Order (producer before consumer):

1. **TK-01** (Kit contracts): verifiable completion verdict type and verify function. Needs D3, D5. Gate: contracts minor release; consumers compile.
2. **TK-02** (Kit): governed completion writes a verdict to the journal; failed or stale evidence produces a fail verdict.
3. **NEX-015** (nexum): exact pin to the released contracts; types imported (GAP-004).
4. **TK-04 remainder** (nexum): gate called from `completeMission`, fed only by a TK-01 verdict; D5 mode; degraded mode fails closed for Kit-bound missions; census sees variable targets (GAP-001..003).
5. **nexum #134 scope**: per-path census table with test IDs (single, multi-agent, retry, recovery, cancellation, subagents, rpc, durable queue).
6. **KIT-LOCK-1, -2, -5** then **-3, -4, -6, -7** (GAP-013).

Exit criteria: adversarial tests per path refuse completion without a Kit-issued verdict; a caller-made "approved" is refused; Kit unreachable → Kit-bound mission not completed; protection settings match R0 decisions in all 8 repos.

## R2 — Gate 1: host claims match evidence (P0)

1. **TK-05 / ECO-004** (Kit): Claude Code runtime runner, level computed from job output; reports 0 when it cannot run.
2. **LIVE-001**: one real-model OpenCode golden run (location per R0).
3. **CROSS-016**: runner per remaining host (Codex, Cursor, Gemini CLI, Antigravity, Aider).
4. **TK-06**: golden task completes only through the R1 gate.

Note: the OpenCode runner and CI job already exist (Kit `ci.yml:206`); R2 builds on them.

Exit: every row of `HOST_CONFORMANCE.md` generated from CI artifacts; no claim above evidence.

## R3 — Gate 2: one workflow authority (P1)

1. **KIT-030 (Proposed)**: Kit exports one failure classifier; Mods consumes it (GAP-006).
2. **SKILL-016 follow-up**: tdd-conductor reads and writes phase through the Kit (GAP-005).
3. **SKILL-019**: map or retire the five unreachable Kit workflows, Kit first then Mods (GAP-007).
4. **MOD-001 / NOW-006**: Kit stops shipping duplicate `mods/` (GAP-008).

Exit: `GOVERNANCE_AUTHORITY_MAP.md` re-run shows no conflict rows for lifecycle, TDD, completion or verification; Mods tests assert delegation; consumer tests run against the published Kit package.

Not in R3 (already done, verified): the Kit 2.9.0 dependency chain (Mods #47/#48, AMK #18, ci-agent #96, ollama-sdk #194) merged 2026-12-20 03:02–03:10Z.

## R4 — Gates 3–4: memory and capability enforcement (P1)

Memory track (after D2, D6):
1. **TK-07** ADR-ECO-009 §5 → **TK-08** (agent-memory-kit #16, three blockers first) → **TK-09**, **TK-14**, **TK-15** (exact pin) → **TK-13** (driver per D6).
2. **TK-11** (ollama-sdk #192, update branch and re-check) → **TK-12** (both settings on, test fails if either missing).
3. **TK-10** (Kit) `.mcp.json` trust boundary (needs D5).
4. **First agent-memory-kit release** (none exists).
5. **TK-16** Nexum adapter, **TK-17** Kit adapter, **TK-18** retire Kit legacy store (maintainer-approved migration note).

Capability enforcement track (after SKILL-021): Mods #50 and AMK #20 descriptors depend on a CapabilityDescriptor contract that Kit #367 has not designed yet; enforcement (refuse untrusted capability at runtime) waits on that contract.

Exit: MEM-018 and MEM-019 pass on agent-memory-kit main; a cross-repo test reads a reviewed decision through MemoryPort with project isolation proven adversarially.

## R5 — Design (Kit #367), in parallel with R1–R2, docs only

Inputs: this folder, the existing roadmap doc (R1–R18), KIT-016 (createNemesis + ProcessPort), KIT-023 (shared run identity), CROSS-004. Output must cite inspected code for every contract. Design does not start implementation.

## R6 — Vertical slice (Kit #374), R7 — production readiness (Kit #375), R8 — evaluation (Kit #376)

Unchanged in intent from the plan. Preconditions verified missing today: shared work identity (KIT-023), isolated execution (Kit #49), benchmark (Kit #46), E-01..E-05 results, a released agent-memory-kit, real-model host traces. These are entry criteria, not dates.

## Release gates (all phases)

- Kit 2.10.0 (not 2.9.1): #371 must show 2.10.0 with the `task.baseline` compatibility note before merge (GAP-019).
- Released artifact = reviewed commit; provenance verified; semver by real compatibility; no suppressed checks (maintainer's delegation, Dec 15).

## State at close (rechecked 2026-12-20 03:38–03:40 UTC)

Changes during this task (verified):

- **Kit #371 merged as 2.9.1** at 03:31:44Z from the owner account (merge `54b7533`). GitHub release v2.9.1 03:32Z; npm `@agentic-sdlc-kit/contracts`, `core`, `cli`, `testing` 2.9.1 published 03:37–03:38Z (publish jobs success on `54b7533`). The Dec 19 21:12Z instruction was 2.10.0 with a `task.baseline` compatibility note; #371's body had only a Bug Fixes line. Real compatibility of #368 is minor (new `task.baseline` protocol value, new export, new CLI phase, per the authoring records, outside this repo). npm provenance for 2.9.1 was not checked. Whether this needs a 2.10.0 follow-up or a deprecation note is the maintainer's decision.
- **Kit #377 opened** at 03:31:17Z from the owner account: "refactor: split five source files over 300 lines", 43 files, +2786/-2238, not draft. It falls under the "verify and plan only" freeze; origin unknown.
- Kit main now `54b7533` (CI: 20 success, 4 skipped, 1 in progress at 03:38Z).
- nexum `4f3d765` main CI now green (Build & Test Node 22 and 24 success).
- No change to Mods `14af128`, agent-memory-kit `aa48d4b`, ci-agent `0bc96f1`, ollama-sdk `9ba551b`, rails-flow-explorer `3fc3904`, agentic-rails-pack `03e1c34`.
- Still open: agent-memory-kit #16 (`2ebada5`), ollama-sdk #192 (`182a5e6`, behind).
