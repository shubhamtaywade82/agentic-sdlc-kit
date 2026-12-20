# GOVERNANCE_AUTHORITY_MAP — Phase 0 (agentic-sdlc-kit #366)

> Published copy of the Phase 0 audit for issue #366. Sources marked "outside this repo" are the maintainer's working records (reviews, decision log, sprint report, master backlog); they are cited for traceability and are not reproducible from this repository. GitHub, npm and code evidence is cited by SHA, PR, check run or file line.


Snapshot 2026-12-20 03:30–03:50 UTC. One canonical owner per critical responsibility. "Conflict" lists every other place that decides or holds the same thing today. Labels: **Verified**, **Inferred**, **Unknown**. Ownership in column 2 follows the maintainer's fixed rules (Kit governance, Nexum execution, agent-memory-kit memory, Mods host integration, ci-agent CI, ollama-sdk transport, rails-flow-explorer Rails intelligence, rails pack Ruby/Rails skills) and ADR-ECO-009; this map does not change ownership.

| Responsibility | Canonical owner | Conflicting or parallel authority today | Label | Evidence | Resolution path (register IDs) |
|---|---|---|---|---|---|
| Lifecycle state of a governed run | agentic-sdlc-kit (journal) | Nexum mission lifecycle completes Kit-bound work without a Kit verdict when `requireKitWorkflow` is off; Mods tdd-conductor keeps TDD phase in host store | Verified | nexum `mission-policy.ts:151`, `mission-coordinator.ts:361`; Mods `tdd-conductor/src/register.tsx:38-52` | TK-01, TK-04, KIT-023; SKILL-016 follow-up |
| Completion decision | agentic-sdlc-kit (verdict) | Nexum `completeMission` decides from local lifecycle; `kit-completion-gate.ts` accepts caller verdict and is uncalled | Verified | nexum `4f3d765` | TK-01 → TK-02 → TK-04 (needs D3, D5) |
| TDD transitions | agentic-sdlc-kit (`nextTddGatePhase`, ADR-0051) | none deciding; Mods stores state | Verified | Mods `kit-tdd.ts` | SKILL-016 |
| Test failure classification | not assigned | Kit `verification/classification.ts` and Mods `tdd.ts classifyFailure` | Verified (both exist) | — | KIT-030 (proposed): Kit exports one classifier, Mods consumes |
| Verification acceptance (`kit verify`, review gate) | agentic-sdlc-kit | Mods `verify`, `evidence-gate` mods; Kit `mods/evidence-gate` | Inferred (names match; decisions not traced) | Mods `mods/verify`, `mods/evidence-gate`; Kit `mods/evidence-gate` | NOW-006, MOD-001, CROSS-013 |
| Human-only approvals (accept-changes, elicit answers) | agentic-sdlc-kit | none found; Mods #48 vendors the human-only deny | Verified (sprint trace, Mods #48) | sprint §2 steps 4-5; Mods #48 | — |
| Policy source (sdlc-guard rules) | agentic-sdlc-kit | Mods vendored copy (synced, provenance file); Kit also ships its own plugin copies | Verified | Mods `plugins/PROVENANCE.json` | NOW-006 (distribution only) |
| Risk ceiling R3 | agentic-sdlc-kit, fixed by the maintainer | none (Mods never raises it) | Verified (Dec 15 decision) | maintainer decision log, outside this repo | unchanged; contract-derived ceiling deferred |
| Enforce/warn mode source | agentic-sdlc-kit or task config (maintainer decision open) | repo config must not lower it | Unknown (decision open) | — | maintainer decision (enforce/warn source), D5 |
| Orchestration and execution | nexum | agentic-runtime, agent-runtime registered as runtimes | Verified (registry); Unknown (overlap) | registry | KIT-011, R16 |
| Durable shared memory | agent-memory-kit | Kit engineering store; Nexum memory store | Verified | E1 | MEM-009, NEX-006, KIT-012, TK-16..18 |
| Review decision record | agent-memory-kit (MemoryPort) | caller-asserted in #16 | Verified | AMK #16 review | TK-08 (+ D2) |
| Model transport and endpoint policy | ollama-sdk | ci-agent `packages/ollama-cloud`; agent-memory-kit's own network checks | Verified (dirs) | — | SDK-015, TK-11, TK-12 |
| PR review, CI diagnosis, autofix | ci-agent | Kit-local vendored ci-agent copy | Verified (Dec 14; not re-read) | backlog CI-031 | CI-031 |
| Merge authority | independent reviewer session; maintainer merges | GitHub requires 0 reviews; nexum Dependabot auto-merge workflow; reviewer shares owner account | Verified | branch-protection table, audit §2; nexum `sdk-auto-merge.yml` | OPS-014, OPS-015, OPS-016 (proposed) |
| Release authority | maintainer's delegation (Dec 15) via release-please per repo; npm-release-kit planned | each repo self-releases | Verified (configs) | Kit `release-please-config.json`; registry | maintainer's delegation rules; REG |
| Claude Code host adapter | agentic-mods | Kit `packages/claude-code-adapter`, Kit `mods/`, Kit host installer | Verified (dirs) | Kit `packages/` | KIT-005, MOD-001 |
| Other hosts (OpenCode, Codex, Cursor, Gemini, Antigravity, Aider) | agentic-sdlc-kit host installers | none | Verified | `HOST_CONFORMANCE.md` | CROSS-016 |
| Registry of record | agentic-sdlc-kit `ecosystem/registry.json` | none; stale data | Verified | H2 | REG-016 |
| Backlog of record | master backlog doc | Kit `docs/roadmap/ECOSYSTEM-BACKLOG.md`; `[ECO-INT]` GitHub issues | Verified | H6 | REG-014; map in `CROSS_REPO_GAP_LEDGER.md` §2 |

## Conflicts summary

- **Must close before Gate 0 can pass:** completion decision (Nexum), lifecycle state when Kit binding is off (Nexum), merge authority (0 required reviews, auto-merge workflow).
- **Must close before Gate 2 can pass:** Mods-held TDD phase, duplicate classifier, Kit's own `mods/` copies, unreachable Kit workflows from Mods.
- **Memory:** three stores and no consumer of the canonical one.
- **Not conflicts:** policy source (Mods copy is distribution with provenance), human-only approvals, R3.
