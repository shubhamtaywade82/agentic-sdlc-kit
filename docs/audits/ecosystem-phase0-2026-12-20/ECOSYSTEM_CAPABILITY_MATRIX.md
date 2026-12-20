# ECOSYSTEM_CAPABILITY_MATRIX — Phase 0 (agentic-sdlc-kit #366)

> Published copy of the Phase 0 audit for issue #366. Sources marked "outside this repo" are the maintainer's working records (reviews, decision log, sprint report, master backlog); they are cited for traceability and are not reproducible from this repository. GitHub, npm and code evidence is cited by SHA, PR, check run or file line.


Snapshot 2026-12-20 03:30–03:50 UTC. Commit SHAs are in `ECOSYSTEM_AUDIT.md` §2. Labels: **Verified** (read at SHA/PR/file), **Inferred**, **Unknown**.

Status vocabulary (register §15 B): Completed and verified · Implemented, needs verification · In progress · Planned · Blocked. A capability is "Completed and verified" only when a deterministic run or check observed it; code plus green CI is "Implemented, needs verification".

## 1. Core capabilities

| # | Capability | Canonical owner | Other implementations found | Status | Label | Evidence | Depends on | Register IDs |
|---|---|---|---|---|---|---|---|---|
| 1 | Lifecycle state, workflow engine (feature, fix, refactoring, regression, release, review, tdd) | agentic-sdlc-kit | Mods workflow-conductor drives feature and fix only, via Kit CLI | Implemented, needs verification (fix verified in OpenCode with scripted model) | Verified | Kit `workflows/`; Mods `kit-bridge.ts:62` | — | KIT-*, SKILL-019 |
| 2 | TDD gate (phase transitions, production-write rule, test-path rule) | agentic-sdlc-kit (ADR-0051) | Mods tdd-conductor stores phase in host store; decisions call Kit functions | Implemented, needs verification | Verified (code) | Mods `kit-tdd.ts:1-19`, `tdd-conductor/src/register.tsx:38-52` | — | SKILL-016, KIT-024..029 |
| 3 | Test failure classification | unassigned | Kit `verification/classification.ts`; Mods `packages/core/src/tdd.ts` | Duplicate | Verified (both exist) | see A7 | — | new: KIT-030 (proposed) |
| 4 | Completion gate and verdict | agentic-sdlc-kit (verdict) / nexum (enforce) | Nexum `kit-completion-gate.ts` (uncalled, caller-supplied verdict) | Kit side: Implemented, needs verification. Nexum side: In progress (TK-04 partial) | Verified | nexum `4f3d765` | D3, D5 → TK-01 → TK-02 → TK-04 | TK-01, TK-02, TK-04, KIT-023 |
| 5 | Evidence ledger, journal integrity | agentic-sdlc-kit | — | Implemented, needs verification | Inferred (journal verify used in sprint trace) | sprint §2 step 9-10 | — | KIT-*, CROSS-006 |
| 6 | Policy decisions (sdlc-guard) | agentic-sdlc-kit | Mods vendors 4 Kit plugins at v2.9.0 `4b605fb`; Kit also ships its own 7 plugins and 9 mods | Implemented, needs verification | Verified | Mods `plugins/PROVENANCE.json`; Kit `plugins/`, `mods/` | — | NOW-006, MOD-001 |
| 7 | Lock signing (`kit lock sign/verify-lock`) | agentic-sdlc-kit | — | Implemented with 5 known defects | Verified | `keys.ts:5-20`, `lock.ts:58-62` | — | KIT-LOCK-1..7 |
| 8 | Execution runtime, mission orchestration | nexum | agentic-runtime, agent-runtime listed as runtimes in registry | Implemented, needs verification | Verified (nexum code); Unknown (others) | registry | — | KIT-011, FACTORY-003, R16 |
| 9 | Kit-governed binding of Nexum missions | nexum (consumer of Kit) | — | Opt-in (`requireKitWorkflow=false` default) | Verified | `mission-policy.ts:151` | D5 | TK-04, NEX-007 |
| 10 | Shared durable memory | agent-memory-kit (ADR-ECO-009) | Kit engineering store; Nexum `src/memory/store.ts` | Not integrated; 0.1.0 unreleased | Verified | see E1-E2 | D2, D6, TK-07..15 | MEM-009, MEM-016..020, NEX-006, KIT-012, TK-07..18 |
| 11 | Review decision storage (R4/DM-9) | agent-memory-kit | — | In progress (PR #16, 3 blockers) | Verified | AMK `sqlite-store.ts:577`, #16 | D2 | TK-08, MEM-018 ("MEM-022" in #16) |
| 12 | Model transport | ollama-sdk | ci-agent `packages/ollama-cloud`; ollama-sdk also has agent/skills/mcp/opencode modules | Implemented, needs verification | Verified (dirs) | ollama-sdk `src/`, ci-agent `packages/` | — | SDK-015 |
| 13 | Endpoint policy for model calls | ollama-sdk | agent-memory-kit has its own private-network checks | In progress (TK-11 #192 open, behind) | Verified | ollama-sdk #192 | — | TK-11, TK-12, MEM-019-SDK |
| 14 | PR review, CI diagnosis, bounded autofix | ci-agent | Kit-local vendored ci-agent (CI-031); consumers pin different action SHAs | Implemented, needs verification (0.7.0 released with provenance) | Verified (release); Inferred (behaviour) | ci-agent `0bc96f1`; nexum `ai-review.yml:69`; ollama-sdk `ai-*.yml` | — | CI-*, CI-031, CI-032 (done: ollama-sdk #189) |
| 15 | Rails code intelligence (read-only) | rails-flow-explorer | Mods `rfe-explorer` mod consumes it | Implemented, needs verification (0.4.0) | Verified (release) | rfe releases; Mods `mods/rfe-explorer` | — | RFE-*, RFE-013 |
| 16 | Claude Code host integration | agentic-mods | Kit `packages/claude-code-adapter`, Kit `mods/`, Kit host installers | Verified level 0 | Verified | `HOST_CONFORMANCE.md:36` | ECO-004 runner | KIT-005, CROSS-016 |
| 17 | OpenCode host integration | agentic-sdlc-kit (guard plugin, installer) | — | Verified level 3 (scripted model) | Verified | `HOST_CONFORMANCE.md:41`, `ci.yml:206` | LIVE-001 for real model | KIT-005, CROSS-016 |
| 18 | Codex, Cursor, Antigravity, Gemini CLI, Aider integration | agentic-sdlc-kit (config generation) | — | Verified level 0 | Verified | `HOST_CONFORMANCE.md:37-42` | runners per host | KIT-005, CROSS-016 |
| 19 | Ecosystem registry | agentic-sdlc-kit | — | Implemented; data stale since 12-17 | Verified | `ecosystem/registry.json`, `observed.json` | REG-016 scheduled job | REG-008, REG-013, REG-016 |
| 20 | Release authority (npm) | npm-release-kit (registry: `planned` for Kit) | each repo runs release-please itself | Planned | Verified (registry field); Unknown (npm-release-kit code) | registry `releaseAuthorityStatus: planned` | — | REG-*, OPS-* |
| 21 | Reusable CI workflows | engineering-workflows | — | Unknown (registry says verified) | Unknown | SHA only | — | — |
| 22 | Ruby/Rails skills | agentic-rails-pack | — | Implemented, needs verification (v1.6.1) | Verified (release, required CI green) | rails-pack releases | — | SKILL-013 |
| 23 | Node, React, persona skills | node-agent-skills, react-agent-skills, operator-persona-skills | — | Unknown this pass | Unknown | SHA only | — | SKILL-020 |
| 24 | Local editor and preview | local-workbench | — | Unknown this pass | Unknown | SHA only | — | DEV-* |
| 25 | Capability manifests (Mods) | agentic-mods | — | Implemented as descriptions, not enforcement | Verified (#43 merged unreviewed, per Dec 17); enforcement absent per Dec 18 | Mods `mods/*/.claude-plugin/capabilities.json` | SKILL-021 decision | SKILL-021, Mods #50, Kit #373 |
| 26 | Evaluation programme (E-01..E-05) | agentic-sdlc-kit (E-05: agentic-rails-pack) | — | Planned | Verified (rows only) | Kit `ECOSYSTEM-BACKLOG.md:100-104` | Kit #46 | CROSS-010, CROSS-017, KIT-007, FACTORY-009 |
| 27 | Shared work identity across repos | unassigned (KIT-023 proposes Kit) | — | Planned | Inferred | — | KIT-016, CROSS-004 | KIT-023 |
| 28 | Isolated execution | agentic-sdlc-kit (#49) | Mods #10 proposes the same | Planned | Verified (issues) | Kit #49, Mods #10 | — | KIT-007 |

## 2. Cross-repository dependencies observed (verified unless marked)

| Consumer | Producer | Form | State |
|---|---|---|---|
| agentic-mods `packages/core` | Kit contracts + core | exact `2.9.0` | current |
| agent-memory-kit | Kit contracts | `^2.9.0` (caret) | current, not exact (TK-15) |
| ci-agent | Kit contracts | `^2.9.0` (per #96 title) | current |
| ollama-sdk | Kit contracts | `^2.9.0` (per #194 title) | current |
| nexum | Kit | docs pin only, 2.6.0 `a6f5560` | stale; no package dependency |
| nexum | ollama-sdk | `^1.30.2` | current |
| nexum, ollama-sdk | ci-agent Action | SHA pins `e6892ef`, `a642b82` | differ from each other and from ci-agent main |
| Kit, nexum | agent-memory-kit | none | not integrated |
| Mods | Kit plugins (vendored) | copy at v2.9.0 `4b605fb` | in sync for the 4 vendored plugins |
