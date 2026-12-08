# SMP-001 Baseline Audit — agentic-sdlc-kit

Read-only audit of `shubhamtaywade82/agentic-sdlc-kit` default branch (`main`), taken as the fresh baseline before the Shared Memory Platform (SMP-001) work. Branch `docs/shared-memory-implementation` was deliberately ignored; everything below is evidence from `main` only. No repository files were modified and nothing was pushed.

## 1. Baseline and environment

| Item | Value |
|---|---|
| Commit SHA | `77db5617d89bf6b1748738be92661166a5c77812` (matches the expected SHA) |
| Branch | `main` (anonymous fresh clone; remote also has `origin/ccr-7c0b2f14-t9cn9u` and `origin/docs/shared-memory-implementation`, both ignored) |
| Last commit | `docs(architecture): global agentic development environment specification (#198)` — Shubham Taywade, 2026-12-08 04:14:30 +0000 (committed by GitHub, co-authored-by Claude) |
| Clone date/time | 2026-12-08 ~04:39 UTC |
| Node | `v24.23.0` (`node --version` exit 0) |
| pnpm | `12.21.0` — not preinstalled in the sandbox; see §9 for how it was obtained |
| Repo version | `agentic-sdlc-kit` `1.18.0` (root `package.json`); all `packages/*` also 1.18.0 |

Version notes: root `package.json` `engines.node` is `">=22"` and `packageManager` is `pnpm@12.21.0`; `CONTRIBUTING.md` says "Node 22+ and pnpm 12.21.0", while `AGENTS.md` and `QUICKSTART.md` still say Node `>= 20.11.0` (doc drift).

## 2. Repository overview and package graph

**Root facts** (from `AGENTS.md`, `CONTRIBUTING.md`, `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`):

- Product: "Agentic SDLC Kit — runtime-independent SDLC system for AI coding assistants"; MIT; ESM (`type: module`); private monorepo.
- pnpm workspaces: `packages/*`, `plugins/*`, `fixtures/*`, `mods/*` (`pnpm-workspace.yaml` + root `workspaces`); install reported **27 workspace projects**.
- Root scripts: `build`, `typecheck`, `lint`, `format`, `test`, `test:contract`, `test:tooling` (node --test on 4 script test files), `check:architecture`, `milestones:check`, `marketplace:generate/validate`, `registry:validate`, `verify`, `clean`, `docs:dev/build/preview` (VitePress), `kit` (starts the CLI), `mcp:smoke`.
- `verify` = `check:architecture && milestones:check && build && lint && typecheck && test && test:tooling`.
- Root devDeps: ESLint 10.x, TypeScript ^6.0.3, tsx, prettier, vitest ^5.1.2, vitepress, esbuild.
- `tsconfig.base.json`: ES2022, NodeNext, strict, `noUncheckedIndexedAccess`, composite/incremental, isolatedModules.
- `.gitignore` covers: `node_modules/`, `dist/`, `.ai-kit/state/`, `.ai-kit/journal/`, `.ai-kit/reports/`, `.claude/`, `.agentic-mods/{state,audit}/`, `.env*`, vitepress cache/dist.
- `AGENTS.md`: 35 CLI commands (verified: dispatcher registers exactly 35), architectural invariants (§3 below), code standards, safety boundaries requiring human approval for push/merge/release/publish.
- README (headers only): install via npm, 35 commands across inspect/init/elicit/feature/fix/new/verify + "Memory & Self-Evolution (CLSE)", host setup (`kit host`), MCP tools, Claude Code plugin marketplace, skills packs, monorepo structure.
- QUICKSTART (headers only): npm or from-source install, onboarding, scaffolding, feature workflow, bug fixing, verification, CLSE, plugins.

**Package graph** (runtime `workspace:*` dependencies from each `package.json`):

| Package | Name | Version | Key scripts | Workspace deps |
|---|---|---|---|---|
| `packages/contracts` | `@agentic-sdlc-kit/contracts` | 1.18.0 | build/typecheck/test/test:contract | — (only `zod ^4.6.7`) |
| `packages/core` | `@agentic-sdlc-kit/core` | 1.18.0 | same | contracts |
| `packages/cli` | `@agentic-sdlc-kit/cli` | 1.18.0 | + `start` (`node dist/index.js`), `bin: kit` | contracts, core (+ testing as devDep; MCP SDK pinned, see §6) |
| `packages/claude-code-adapter` | `@agentic-sdlc-kit/claude-code-adapter` | 1.18.0 | same | contracts |
| `packages/mod-sdk` | `@agentic-sdlc-kit/mod-sdk` | 1.18.0 | same | contracts, core, zod |
| `packages/testing` | `@agentic-sdlc-kit/testing` | 1.18.0 | same | contracts |
| `packages/cockpit` | `@agentic-mods/cockpit` | 0.1.0 | build/test(`--passWithNoTests`)/typecheck | contracts, core, mod-sdk |
| `packages/external-mod-adapters` | `@agentic-mods/external-mod-adapters` | 0.1.0 | same | contracts, core, mod-sdk |
| `packages/preset-resolver` | `@agentic-mods/preset-resolver` | 0.1.0 | same | contracts, core, mod-sdk |
| `packages/sdlc-bridge` | `@agentic-mods/sdlc-bridge` | 0.1.0 | same | contracts, core, mod-sdk |
| `packages/workflow-ui` | `@agentic-mods/workflow-ui` | 0.1.0 | same | contracts, core, mod-sdk |
| `plugins/sdlc-guard` | `@agentic-sdlc-kit/plugin-sdlc-guard` | 0.9.1 (private) | build/typecheck/test | mod-sdk (devDep only) |
| `plugins/secret-guard` | `@agentic-sdlc-kit/plugin-secret-guard` | 0.9.1 | same | mod-sdk (dev) |
| `plugins/model-router` | `@agentic-sdlc-kit/plugin-model-router` | 0.9.1 | same | mod-sdk (dev) |
| `plugins/run-observer` | `@agentic-sdlc-kit/plugin-run-observer` | 0.9.1 | same | mod-sdk (dev) |
| `mods/{architecture-guard, change-contract, evidence-gate, pr-readiness, regression-orchestrator, release-conductor, sdlc-controller, tdd-conductor}` | `@agentic-mods/*` | 0.1.0 | build/test(`--passWithNoTests`)/typecheck/clean | contracts, core, mod-sdk |
| `mods/audit-visualizer` | — (no package.json; hooks-only Claude Code plugin, not a workspace project) | — | — | — |
| `fixtures/*` | fixture projects (node-typescript, node-fullstack, react-spa, rails-api, ruby-rspec) | — | — | — |

**Dependency edge list** (A -> B, workspace-internal): core -> contracts; cli -> contracts, core; claude-code-adapter -> contracts; mod-sdk -> contracts, core; testing -> contracts; cockpit -> contracts, core, mod-sdk; external-mod-adapters -> contracts, core, mod-sdk; preset-resolver -> contracts, core, mod-sdk; sdlc-bridge -> contracts, core, mod-sdk; workflow-ui -> contracts, core, mod-sdk; plugin-{sdlc-guard,secret-guard,model-router,run-observer} -> mod-sdk (devDep); each mods/* -> contracts, core, mod-sdk.

**Role of contracts**: `packages/contracts` is the shared contract layer — all public zod schemas and types ("Depends on nothing"); every other package imports from it. Import direction is strictly downward: contracts <- {core, claude-code-adapter, testing} <- {cli, mod-sdk, @agentic-mods/*} <- {plugins/*, mods/*}; no package imports a sibling's `dist/`.

## 3. Architecture rules and checker

**How to run**: `pnpm run check:architecture` (root `package.json` → `tsx scripts/check-architecture.ts`). It is the first step of `pnpm run verify` and runs in CI.

**What it enforces** (`scripts/check-architecture.ts`, allow-lists at lines 38–99): scans `src/`, `hooks/`, `policies/` TS files of each listed package for import statements (`import`/`export ... from`, quoted dynamic `import(...)`) and rejects `@agentic-sdlc-kit/*` imports outside the allow-list:

1. `contracts`: no sibling imports at all.
2. `core`: only `@agentic-sdlc-kit/contracts`.
3. `cli`: only `@agentic-sdlc-kit/contracts`, `@agentic-sdlc-kit/core`.
4. `testing`: only `@agentic-sdlc-kit/contracts`.
5. `claude-code-adapter`: only `@agentic-sdlc-kit/contracts`.
6. `mod-sdk`: `contracts` + `core`.
7. `plugin-sdlc-guard` / `plugin-secret-guard`: `contracts`, `core`, `mod-sdk`; `plugin-model-router` / `plugin-run-observer`: `contracts`, `mod-sdk`. Plugins must not import from `cli` or each other.
8. No package may import from a sibling's `dist/` (rejected outright, lines 178–185).
9. Exception (PR3 / ADR-0019 §4): `*.test.ts` / `test-*.ts` files may additionally import `@agentic-sdlc-kit/testing`.

**Second gate — MCP SDK boundary** (`scripts/sdk-boundary.ts`, invoked from `check-architecture.ts:checkSdkBoundary`, ADR-0029): only `packages/cli/src/application/external-mcp/**` plus `packages/cli/src/application/agent-tools/mcp-server.ts` (+ its test) may import `@modelcontextprotocol/*`. Outside that boundary it also rejects: `node:module`/`module` loader builtins, and any dynamic `import()`/`require()` whose first argument is not a single quoted literal (computed specifiers fail closed). The scan walks the whole repo (skipping `node_modules`, `dist`, `.git`) and strips comments/regexes conservatively.

**Notes**: `AGENTS.md` §2 lists 8 invariants (matches the code, including mod-sdk and plugin rules); `CONTRIBUTING.md` lists an older 6-rule variant (no mod-sdk/plugin lines) — minor doc drift. The per-package allow-list covers only the 6 `packages/*` + 4 `plugins/*` entries; the `@agentic-mods/*` packages (`cockpit`, `external-mod-adapters`, `preset-resolver`, `sdlc-bridge`, `workflow-ui`) and `mods/*` are **not** in `PACKAGES`, so their sibling imports are only covered by the repo-wide SDK-boundary walk, not the allow-list gate.

## 4. ADR summaries

ADR directory: `docs/adr/` contains **38 files** — `ADR-0001` … `ADR-0030` (30 numbered) plus `ADR-ECO-001` … `ADR-ECO-008`. **Highest ADR number: ADR-0030.** There is **no README or index file** in `docs/adr/`.

Numbered index (titles from filenames): 0001 typescript-primary-language, 0002 pnpm-workspaces, 0003 modular-monorepo, 0004 runtime-independent-core, 0005 claude-code-first-adapter, 0006 independently-installable-plugins, 0007 shared-contracts-workflow-engine, 0008 project-yml-configuration, 0009 explicit-approval-least-privilege, 0010 one-engine-many-entry-points, 0011 shared-security-contracts-before-mods, 0012 separate-bugfix-refactor-state-machines, 0013 cli-vs-slash-commands-distinct, 0014 mod-sdk-as-runtime-adapter, 0015 four-focused-runtime-mods, 0016 self-evolution-engine-separate-subsystem, 0017 two-learning-loops, 0018 adopting-pocock-practices, 0019 hybrid-execution-model, 0020 agent-capability-and-permission-boundary, 0021 host-driven-agent-protocol, 0022 test-strength-evidence, 0023 engineering-constitution, 0024 local-runtime-and-persistence, 0025 engineering-memory-consolidation, 0026 learning-events-and-candidate-expiry, 0027 cross-repository-knowledge-sharing, 0028 continuous-repository-improvement, 0029 mcp-integration-architecture, 0030 learned-rule-graduation. ECO series: 001 canonical-repository-ownership, 002 ci-agent-consolidation, 003 kit-mods-boundary, 004 npm-publication-authority, 005 shared-ecosystem-registry, 006 project-kind-vs-stack, 007 compatibility-and-pins, 008 ai-execution-boundary.

### ADR-0017 — Two learning loops (fast per-task, slow periodic). Status: **Accepted** (2026-11-19)
- Fast loop runs on every workflow completion: collect evidence → normalize → update **project-scoped** memory only (autonomy L0–L2); output is `ExperienceEpisode` records + scoped `EngineeringMemory` updates + candidate `EngineeringLesson` records (confidence "hypothesis").
- Slow loop is periodic (default: every 20 completed workflows OR 3+ independent episodes flag the same recurring issue): pattern analysis → hypotheses → Evolution Lab experiments on held-out benchmarks → improvement PR (L4) → human approval (L5) → release.
- Frequency is evidence-driven, not time-driven.
- `EngineeringMemory` has two scopes: `project` (fast-loop writable) and `global` (slow-loop only, L4+).
- Consequences state the "M13 observer" produces `ExperienceEpisode` as a side effect of `turn.complete`/`session.end` — **code does not do this today** (see §5).
- References `packages/contracts/src/learning/experience-episode.ts`, `engineering-memory.ts`, `evolution/improvement-hypothesis.ts`.

### ADR-0025 — Consolidate engineering memory into `EngineeringMemoryEntry`. Status: **Proposed** (2026-11-28)
- Two memory models were live: `MemoryEntry` (used by `MemoryStore`, `kit memory`, `kit evolve`, distiller, hypothesis engine) and `EngineeringMemoryEntry` (no consumer at the time).
- Decision: `EngineeringMemoryEntry` is **canonical**; new writes use it; `MemoryEntry` stays readable via a compatibility loader until migration completes; existing `state/memory.json` keeps working.
- Field mapping with stated loss: `summary`→`title`, `domain`→tag `domain:<v>`, `provenance` strings→tags (never promoted to `source.episodeIds`), `type`→`level`, `appliedCount`/`successCount`→new optional `usage` object (the only schema change); migrated scope is always `project`.
- Memory is evidence, never an enforceable rule; activation of a proposed `EngineeringRule` is a reviewed Git change (ADR-0023).
- Retrieval stays deterministic (scope/tag filters, then full text); embeddings out of scope.
- Migration is staged: compatibility loader → one-way converter (writes new file, keeps original) → deprecate `MemoryEntry`.

### ADR-0026 — Learning events are privacy-safe; candidates expire unless reviewed. Status: **Proposed** (2026-11-28)
- `LearningEventSchema` is a **strict record with no free text** — only enumerations, identifiers, repository-relative paths and counts; any other key is refused.
- Events are **append-only** under the gitignored state directory; a corrupt line is an error on read, never skipped.
- `kit verify` records one event per run; failure to record is a warning and never changes the verdict.
- A rule violated across **≥3 distinct runs** becomes a memory candidate (`status:proposed`) — never a rule; activation is a reviewed Git change.
- Candidates **expire after 30 days unless reviewed**; expiry marks them and reports counts, never deletes.
- Canonical memory file is `EngineeringMemoryEntry`; `kit learning migrate-memory` copies (never moves) the legacy file and lists lossy fields. `ExperienceCollector` stays as `kit evolve`'s input and is not written by new code.
- Explicitly **not built**: human-correction capture, review-comment mining, and the run-observer hook that would submit events from the mods side.

### ADR-0027 — Cross-repository knowledge sharing is opt-in, explicit, dry-run first. Status: **Proposed**, amended 2026-12-06
- Nothing is shared by default; the **only exportable unit is a graduated memory entry** carrying the hold-out bench delta that graduated it (ADR-0030). The earlier `shareable: true` flag on constitution rules was removed — it carried no evidence.
- `kit knowledge export --dry-run` builds a manifest and reports what would leave; `--bundle <file> --namespace <ns>` writes a **local** bundle file (refuses overwrite), stripping episode ids; nothing is sent.
- Every exported text is scanned by the secret detector (`core/secret-guard`); a finding refuses that entry; scan errors fail closed.
- Only graduated entries move; constitution rules, patterns, decisions, events, baselines and non-graduated memory stay local.
- Import is local, verified (bundle digest, graduation, secret scan) and never active: entries go to a per-namespace store and never enter local engineering memory; all-or-nothing, never overwrites; namespace mismatch or conflicting id refuses the whole import.
- The shared store would be a private Git repo reviewed by PR — not created by this ADR; no transport, no signing (digest detects edit/truncation only), no subscriptions/sync; first namespaces proposed `tooling`, `trading-systems`.

### ADR-0029 — MCP integration architecture (SDK v2, external-tool broker, server ecosystem). Status: **Proposed** with an explicit implemented/not-implemented breakdown (2026-12-02)
- SDK is **v2, pinned**: `@modelcontextprotocol/client` and `@modelcontextprotocol/server` at exact `2.4.0`; `@modelcontextprotocol/sdk` (v1) removed; protocol confined to `packages/cli/src/application/` (enforced by `sdk-boundary.ts`).
- Server serves on `serveStdio(factory)`; protocol negotiation per configured server, default `legacy`.
- One tool registry: `AGENT_TOOL_NAMES` in contracts; server registers `TOOLS`; a test holds `TOOLS` == `AGENT_TOOL_NAMES` and a second test holds the README names every tool. (ADR counted **11** tools then; the registry now holds **23** after the code-intelligence wave.)
- External servers are consumed **only through the broker** (`tool-broker.ts`): valid registry (`.ai-kit/mcp-servers.json`) → server configured+enabled and tool granted by the project → per-call approval (names server+tool, digest of exact arguments, expiry, spent atomically under a cross-process ledger lock in `.ai-kit/state/external-mcp/`) → `started` record written **before** the server is contacted → sanitized environment (`HOME/PATH/SHELL/TERM` + `envAllowlist` names only) → tool confirmed in server's listing, args schema-checked, timeout → bounded result (refused whole, never truncated) → outcome record appended; every attempt writes ≥1 record.
- Execution records are JSON lines in `.ai-kit/state/external-mcp/executions.jsonl` with SHA-256 digests (policy/input/approval/output) and **never** arguments, output, env values or error text.
- Ecosystem: portfolio of capability servers in 5 waves (execution foundation → ecosystem), **none started**; 10 non-negotiable rules per server (no duplicated logic, one policy authority, discovery never authorizes, no evidence fabrication, mandatory limits, no secrets in telemetry, human approval for destructive ops, no shell proxy, structured records).
- Not implemented: every ecosystem server, `kit mcp --profile`, Streamable HTTP, OAuth, resources/prompts, joining external records to the run journal (MCP-06).

### ADR-0030 — Learned rules graduate only on a hold-out bench delta; retire on sustained regression. Status: **Proposed** (2026-12-06)
- Lifecycle: `candidate` → `graduated` (delta clears policy) or stays `candidate` (`delta_below_minimum` / `cost_over_budget`, evaluation recorded); never-evaluated candidates retire after TTL as `expired_unevaluated`; `graduated` → `suspect` on regression → `retired` after `retireAfterRegressions` (≥2) consecutive regressions, or recovers; `retired` is terminal.
- `BenchDelta` = hold-out success rate (candidate − baseline, same suite name+version); tune runs and infrastructure errors excluded; records median-duration % change, 95% interval (Newcombe over two Wilson intervals) and SHA-256 of the canonical candidate report; **graduation reads the interval's lower bound**, not the point estimate.
- Policy defaults: `minDelta` 0, `maxCostDeltaPct` 10, `retireAfterRegressions` 2, `minHoldoutRuns` **100 per side** (raised from 10); candidate TTL stays 30 days.
- Fail-closed by construction: `applyBenchDelta` is the only producer of `graduated`; `EngineeringMemoryEntrySchema` refuses a persisted `graduated`/`suspect` without a delta and a graduated entry with a regressing delta; `GraduationPolicySchema` refuses negative `minDelta`/threshold <2.
- With no bench suite, **nothing graduates** — candidates expire `expired_unevaluated`. Known limit: until #46 supplies a ≥100-run hold-out suite, no rule can graduate through the CLI (intended fail-closed).
- Transitions are journaled on one repository-wide chain, `engineering-memory`, under the existing `journal/feature-runs/` directory (a documented "naming wart"); `kit memory --engineering` is a flag-gated view; the default `kit memory` view reads the legacy store and hides graduated entries; no scheduled re-validation.

## 5. Memory / CLSE inventory

| Capability | Status | Evidence (path) | Notes |
|---|---|---|---|
| Legacy `MemoryStore` / `MemoryEntry` | **implemented (legacy)** | `packages/contracts/src/learning/memory.ts`; `packages/core/src/learning/memory-store.ts` | Zod `MemoryEntrySchema` (id/type/domain/summary/content/confidence/provenance/appliedCount/successCount/timestamps; types episodic/semantic/procedural). `MemoryStore` class: put/get/list/search/`recordApplication` (Wilson 95% lower-bound confidence), `saveToDisk`/`loadFromDisk`. Legacy `memory.json` format: `{schemaVersion: 1, entries: [...]}` written atomically (tmp+rename) to **hardcoded** `<root>/.ai-kit/state/memory.json` (not `KIT_STATE_DIR`-aware). Consumed by `kit memory` (default view) and `kit evolve`. |
| `EngineeringMemoryEntry` + engineering-store | **implemented (canonical)** | `packages/contracts/src/learning/engineering-memory.ts`; `packages/core/src/learning/engineering-store.ts` | Canonical CLSE memory (ADR-0025). Fields: schemaVersion, id, level (episodic/semantic/procedural/**meta**), scope (project/organization/global), scopeId, title, content, `source {episodeIds, derivation: automatic\|manual\|approved-pr}`, confidence, createdAt, lastValidatedAt?, expiresAt?, tags, optional `lifecycle` (ADR-0030) incl. `BenchDelta`, optional `usage {appliedCount, successCount}`. Store: `kitStateRoot(root)/state/engineering-memory.json` (KIT_STATE_DIR-aware), JSON array, every entry Zod-validated on read **and** write, atomic write. |
| `LearningEvent` | **implemented** | `packages/contracts/src/learning/learning-event.ts`; `packages/core/src/learning/learning-events.ts`; `core/src/learning/from-report.ts`; `cli/src/commands/verify.ts:94-98` | Yes, **Zod-validated** (strict schema, `.strict()`, refuses extra keys). Producers: `kit verify` (one event per run, built from report identifiers/counts via `learningEventFromReport`; failure to record = warning only), `kit learning record --file`, MCP tool `kit_learning_record` (`dispatch.ts:191-192`). Consumers: `kit learning propose` (`distillCandidates`), `kit learning status`. Store: append-only JSONL at `kitStateRoot/state/learning/events.jsonl`; corrupt line = error, never skipped. |
| `ExperienceEpisode` | **partial (schema only, unwired)** | `packages/contracts/src/learning/experience-episode.ts` | Full Zod schema (workflow kind, scope, taskFingerprint, kit/runtime versions, components, outcome, evidence refs, feedback, timestamps) exists, but **no producer or consumer in the codebase** (only mention outside its own file: run-observer README's intent). ADR-0017 claims the M13 observer produces these — the code does not. `kit evolve` instead uses the separate `ExperienceRecord` (`contracts/src/learning/experience.ts`, `core/src/learning/experience-collector.ts`, `.ai-kit/state/experiences.json`, free text with redaction). |
| CLSE: candidate lessons | **implemented** | `packages/core/src/learning/candidates.ts` | `distillCandidates(events, now)`: rule violations recurring across ≥ `MIN_RECURRING_RUNS` (3) distinct runs become `EngineeringMemoryEntry` candidates, tagged `candidate`, `status:proposed`, `rule:<id>`, lifecycle `candidate`, `CANDIDATE_TTL_DAYS` 30; pure function; expiry marks, never deletes (`expiredCandidates`). |
| CLSE: graduation gate | **implemented** | `packages/core/src/learning/graduation.ts`; `graduation-store.ts` | `applyBenchDelta` (only producer of `graduated`), `expireUnevaluated`, `lifecycleOf`; `DEFAULT_GRADUATION_POLICY` = minDelta 0, maxCostDeltaPct 10, retireAfterRegressions 2, minHoldoutRuns 100. `applyDeltaToMemory`/`retireExpiredCandidates` persist then journal transitions (chain `engineering-memory`, kind `memory.graduation`); store written first, then journal; append failure reported as "not journaled". |
| CLSE: benchmark / bench evidence | **implemented (no 100-run suite yet)** | `packages/contracts/src/learning/lifecycle.ts` (BenchDeltaSchema); `core/src/learning/bench-delta.ts` (`benchDeltaFromReports`); `core/src/bench/{suite,score}.ts`; `cli/src/commands/bench.ts`; `tooling/bench/`; `benchmarks/fix-corpus/`; `docs/benchmarks/README.md` | `BenchDelta`: suiteName/version, split `holdout`, success rates, delta + 95% bounds, costDeltaPct, holdoutRuns, sha256 reportDigest, evaluatedAt. `kit bench run --suite` / `report`; fix-corpus derived from this repo's own fix commits (`scripts/derive-fix-corpus.mjs`, ~12 tasks) — far below the 100-holdout-runs graduation threshold, so fail-closed: nothing can graduate through the CLI today. |
| CLSE: graduated skills / procedural knowledge | **partial** | `core/src/knowledge/gate.ts` (`isExportable`); `graduation.ts`; `distiller.ts:70`; `memory-migration.ts` | "Graduated" is a lifecycle state of memory entries (not Skills packs): only `graduated` + delta entries are exportable (`kit knowledge export`). Procedural level exists in both schemas and migration maps it 1:1, but the distiller only emits `type: 'semantic'` lessons; no procedural rule generation. No scheduled re-validation of graduated entries. |
| CLSE machinery overall (legacy M28–M33 stack) | **implemented (legacy, parallel to new stack)** | `core/src/learning/{experience-collector,distiller,hypothesis-engine,evolution-lab,promotion-gate,evaluation-metrics}.ts`; `cli/src/commands/evolve.ts` | Fast/slow loop v1: ExperienceCollector (`.ai-kit/state/experiences.json`, hardcoded), KnowledgeDistiller (`MemoryEntry` lessons, ≥2 failure threshold), hypothesis engine, EvolutionLab (honest `not-run` reporting), promotion gate — feeding `kit evolve`. ADR-0026 says new code must not write the collector. |
| run-observer | **implemented (bounded in-memory only, no durability)** | `plugins/run-observer/policies/trace-store.ts`; `plugins/run-observer/README.md`; `hooks/register.ts` | Observes `session.start`, `turn.start`, `turn.step` (model + token usage), `tool.call` (name/duration/ok), `turn.complete` (answer/duration/usage/isAborted/agentId, `partial: true` if usage missing). Output: published at `$.state.run-observer.store` for a future `kit runs` command **that does not exist**. Persistence: **none** — `TraceStore` caps 10,000 events/run (truncated flag) and 100 runs with oldest-run eviction; README: "the store is in-memory only: nothing survives the session"; file-backed collector (`.ai-kit/reports/runs/`) is planned (M13) and absent. Does not emit LearningEvents or ExperienceEpisodes (ADR-0026 lists the hook as a follow-up). |
| CLI `kit memory` (incl. `--engineering`) | **implemented** | `packages/cli/src/commands/memory.ts`; `memory-engineering.ts` | `kit memory [query] [--domain] [--list\|-l] [--json] [--engineering] [--help]`. Default view reads the **legacy** store; `--engineering` switches to the canonical store, printing each entry's lifecycle state, consecutive regressions and bench evidence line (suite, rates, delta, 95% CI, runs, cost, report digest). Read-only. |
| CLI `kit learning` | **implemented** | `packages/cli/src/commands/learning.ts` | Subcommands: `record --file <event.json>`, `propose` (distill candidates + retire TTL-expired), `status` (event/candidate counts incl. expired), `migrate-memory` (copy legacy → canonical, keeps original, prints lossy lines; legacy path hardcoded `<root>/.ai-kit` by design), `graduate --entry <id> --baseline <report.json> --candidate <report.json>` (derives delta, applies policy). |
| CLI `kit knowledge` | **implemented** | `packages/cli/src/commands/knowledge.ts`; `core/src/knowledge/{bundle,export,gate,namespace-store}.ts` | `export --dry-run --namespace <ns> [--json]`, `export --bundle <file> --namespace <ns>` (refuses overwrite, strips episode ids), `import --bundle <file> --namespace <ns>` (digest + graduation + secret-scan checks; all-or-nothing; imports land in `kitStateRoot/state/shared/<ns>/entries.json`, never in local engineering memory). No transport. |
| MCP server | **implemented** | `packages/cli/src/application/agent-tools/mcp-server.ts`; `packages/cli/package.json` | Served by `packages/cli` (`kit mcp`). SDK **v2**: `@modelcontextprotocol/client` 2.4.0 + `@modelcontextprotocol/server` 2.4.0 (exact pins; lockfile confirms `core@2.4.0`). Tools registered via `server.registerTool(name, {description, inputSchema: strict zod contract}, handler → callAgentTool)`; `serveStdio` on `StdioServerTransport`. Full `AGENT_TOOL_NAMES` (23) in §6. |
| External-MCP policy / broker | **implemented** | `packages/cli/src/application/external-mcp/{tool-broker,tool-policy,tool-discovery,execution-recorder,ledger-lock,server-config,effective-config,user-registry,client-manager,transport/stdio}.ts`; `docs/MCP_INTEGRATION.md` | Broker is the only path to external MCP tools (details in §6): registry validation, grants, per-call single-spend approvals, ledger lock, started/outcome records, sanitized env, bounded results. |
| Host integrations / installers | **implemented** | `cli/src/commands/host.ts`, `host-apply.ts`, `host-mcp.ts`; `core/src/host-instructions/{targets,procedure,managed}.ts`; `docs/HOST_INTEGRATIONS.md` | Six hosts: claude-code, codex, cursor, agy, gemini, aider — details in §7. |
| secret-guard | **implemented** | `packages/core/src/secret-guard/{detector,redactor,scanner}.ts`; `packages/contracts/src/secret-guard/*`; `plugins/secret-guard/` | Baseline pure-regex detector over `BUILTIN_DETECTION_RULES` (contracts), findings carry redacted previews only, no Gitleaks dependency. Invoked at: knowledge export gate (`core/src/knowledge/gate.ts` scans title/content/tags, fail closed), journal payload redaction (`workflows/journal.ts` `redactPayload`), experience collector, improvement scan/detectors, elicitation question bank, `kit install`, plugin-linker, claude-code-adapter mod. The `plugins/secret-guard` Claude Code Mod blocks writes that introduce secrets (hooks + policies incl. git-command detection). |
| State root | **implemented (partially adopted)** | `packages/core/src/workflows/state-root.ts`; `docs/architecture/GLOBAL_ENVIRONMENT-PHASE-2.md` | `kitStateRoot(projectRoot, env)`: default `<projectRoot>/.ai-kit`; `KIT_STATE_DIR` (must be absolute, fails closed) relocates machinery to `<KIT_STATE_DIR>/<name>-<sha256[0:8]>/`. Not relocated: project.yml, specs, plans. Resolver users: execution store, orchestrator, journal, last-verify writer, knowledge store, engineering memory, learning events, routing observations, kit feedback. **Hardcoded `.ai-kit` writers remain** (see §10). User-level config: `$XDG_CONFIG_HOME/agentic-sdlc-kit/mcp/servers.json`. State paths: `state/memory.json` (legacy), `state/experiences.json` (legacy), `state/engineering-memory.json`, `state/learning/events.jsonl`, `state/shared/<ns>/entries.json`, `state/external-mcp/executions.jsonl` + `spend.lock`, `journal/feature-runs/*`, `reports/`, `runs/` (snapshots). `.gitignore` covers `.ai-kit/state|journal|reports`; `.ai-kit/constitution/rules/*`, `.ai-kit/scan-ignore`, `.ai-kit/project.yml`, `.ai-kit/improvement.yml` are committed by design. |
| Hash-chained journal | **implemented** | `packages/core/src/workflows/journal.ts`; `contracts/src/observer/journal.ts`; `cli/src/commands/journal.ts`; `graduation-store.ts:22` | Append-only `.ai-kit/journal/feature-runs/<featureId>.jsonl` (via kitStateRoot). Chain: SHA-256 over canonical (key-sorted) JSON of the event minus `hash`; `prevHash` links, `'GENESIS'` at seq 0; `verifyJournal` recomputes and reports the first violation (gap/reorder/mutation/bad digest). Payload strings re-redacted with secret-guard at the boundary. Journal is observability, never authority; write failures never block the workflow; single-writer model documented. Chains in use: one per feature run, plus the repo-wide `engineering-memory` chain (graduation transitions, `MEMORY_JOURNAL_CHAIN`), which lives in the same `feature-runs/` directory (ADR-0030 naming wart). The external-MCP `executions.jsonl` is append-only JSONL with per-record digests but is **not** hash-chained. |

## 6. MCP and agent tools

- **Package**: `@agentic-sdlc-kit/cli`. **SDK major version: v2** (`@modelcontextprotocol/client` 2.4.0, `@modelcontextprotocol/server` 2.4.0, exact; v1 `@modelcontextprotocol/sdk` removed — ADR-0029; lockfile pins `@modelcontextprotocol/core@2.4.0`).
- **Registration**: `mcp-server.ts` builds `McpServer({name:'agentic-sdlc-kit', version:VERSION})` and registers each tool from the single `TOOLS` list via `server.registerTool(name, {description, inputSchema}, handler)`; the handler delegates to `callAgentTool` (double validation: protocol-layer schema + dispatcher schema). Serving: `kit mcp` → `serveStdio(() => createAgentToolServer(ctx))` over `StdioServerTransport`; stdout carries protocol only.
- **Exact `AGENT_TOOL_NAMES` list (23)** — `packages/contracts/src/agent-tools/index.ts:13` + `code-intelligence.ts:78`:
  `kit_next`, `kit_phase`, `kit_status`, `kit_rules_resolve`, `kit_rules_evaluate`, `kit_project_context`, `kit_rules_explain`, `kit_adr_search`, `kit_patterns_search`, `kit_verification_status`, `kit_learning_record`, `kit_code_health`, `kit_code_search`, `kit_code_graph`, `kit_code_symbol`, `kit_code_source`, `kit_code_path`, `kit_code_impact`, `kit_code_changed_impact`, `kit_code_explain`, `kit_code_context`, `kit_external_list`, `kit_external_call`.
  (Verified at runtime from the built package: count = 23.) A drift test holds `TOOLS` == `AGENT_TOOL_NAMES`, and another holds the README's MCP section to name every tool. Every input schema is strict zod; `kit_learning_record` reuses `LearningEventSchema` (free text refused).
- **External-MCP policy/broker**: `tool-broker.ts` is the only path for the kit to call an external MCP tool (also used by the `kit_external_list`/`kit_external_call` gateway tools). Order: (1) registry valid (`.ai-kit/mcp-servers.json` project registry; user registry at `$XDG_CONFIG_HOME/agentic-sdlc-kit/mcp/servers.json` holds definitions only, with no field able to store a secret value); (2) server configured+enabled and tool **granted** by the project (a grant is the only authority; server hints never count; discovery never authorizes); (3) per-call **approval** naming server+tool with the digest of the exact arguments and an expiry, spent once under a cross-process ledger lock (`.ai-kit/state/external-mcp/`, lock reclaimed after 30s, 5s wait → `ledger_locked`); (4) `started` record appended before the server is contacted; (5) sanitized child environment (`HOME/PATH/SHELL/TERM` + `envAllowlist` names; network proxy vars allowlisted by name for npx servers); (6) tool confirmed in the server's own listing, args validated against its schema, called with timeout; (7) bounded result — oversized results refused whole, never truncated, text blocks only, errors reported without text; (8) outcome record appended. Every attempt writes at least one record to `.ai-kit/state/external-mcp/executions.jsonl` (gitignored; digests only). `kit mcp` subcommands: serve (default), `install`, `remove`, `registry`, `servers`, `init-rfe`. `kit mcp --profile` is **not** implemented.

## 7. Host integrations

`kit host list | install <host|all> [--scope user|project] [--dir <project>] [--home <dir>] [--force] [--dry-run] [--json] [--maintainer]` — implemented in `packages/cli/src/commands/host.ts` + `host-apply.ts`, planner in `packages/core/src/host-instructions/targets.ts` (`HOST_IDS`).

Supported hosts and what install writes (targets from `core/src/host-instructions/targets.ts`):

| Host | Default scope | Files written |
|---|---|---|
| claude-code | user | `~/.claude/commands/kit-feature.md`, `kit-fix.md`, `kit-resume.md`, `~/.claude/skills/agentic-sdlc-kit/SKILL.md` (whole files); project scope additionally adds a `kit` entry under `mcpServers` in `.mcp.json`; `--maintainer` adds `kit-audit-spec.md`/`kit-audit-tokens.md` |
| codex | user | `~/.codex/AGENTS.md` (user) or `AGENTS.md` (project) — managed block inside shared file |
| cursor | project | `.cursor/rules/sdlc.mdc` (whole file, alwaysApply frontmatter) + `.cursor/mcp.json` kit MCP entry (when the CLI can resolve the kit path) |
| gemini | user | `~/.gemini/GEMINI.md` (user) or `GEMINI.md` (project) — managed block |
| agy | user | `~/.gemini/skills/agentic-sdlc-kit/SKILL.md` (user scope only; no project surface) |
| aider | project | `CONVENTIONS.md` — managed block (project scope only) |

Behaviour: shared files (AGENTS.md, GEMINI.md, CONVENTIONS.md) only get a replaceable managed block; user-edited files are never overwritten without `--force`; if `kit` is not on PATH the MCP entry is skipped with a warning. Related: Claude Code runtime plugins ship through the repo's own Claude Code plugin marketplace (`.claude-plugin/marketplace.json`, 12 plugins: 4 runtime guards + 8 mods), installable user-scope with no per-project files. Hosts docs: `docs/HOST_INTEGRATIONS.md`.

## 8. State, privacy, and journal

- **State root**: `kitStateRoot` (`packages/core/src/workflows/state-root.ts`) — default `<projectRoot>/.ai-kit`; `KIT_STATE_DIR` (absolute) relocates machinery to `<KIT_STATE_DIR>/<name>-<hash8>/`. Durable project artifacts (project.yml, specs, plans) are deliberately never relocated. User-scope config: `$XDG_CONFIG_HOME` (or `~/.config`)/`agentic-sdlc-kit/mcp/servers.json`. No global config file yet (Phase-2 plan, §10).
- **Privacy posture**: `LearningEvent` is the privacy-safe run record — strict schema, no free text, repo-relative paths only, append-only JSONL, corrupt line = error (ADR-0026). Kit-failure feedback (`.ai-kit/state/kit-feedback/`, off by default via `.ai-kit/improvement.yml`) is limited to a fixed field set with scrubbed error text; nothing is ever sent automatically (`docs/continuous-improvement/PRIVACY.md`). Knowledge export scans every exported text with the secret detector and fails closed (`core/src/knowledge/gate.ts`); journal payloads are re-redacted at the boundary; imported bundles never become active policy. ADR-0017/0025 keep organization/global scopes in schema but no writer creates them today.
- **Journal**: hash-chained, append-only, per-run files at `.ai-kit/journal/feature-runs/<featureId>.jsonl`; SHA-256 over canonical key-sorted JSON, `prevHash` chain from `GENESIS`; `verifyJournal` reports the first tampering (gap, reordering, mutation, bad digest); observability never authority; write failures never block the workflow; single-writer assumption documented. Graduation transitions ride a repo-wide `engineering-memory` chain inside the same directory (ADR-0030 documented wart). External-MCP executions are recorded as digest-only JSONL (not hash-chained).

## 9. Baseline verification results

All commands were run in the fresh clone at `/home/z/my-project/work/agentic-sdlc-kit` on 2026-12-08 (UTC). Exit codes are the real command exit codes (captured without pipes where it matters).

| # | Command | Exit code | Outcome |
|---|---|---|---|
| 1 | `node --version` | 0 | `v24.23.0` |
| 2 | `pnpm --version` | 127 | pnpm not installed in the sandbox |
| 3 | `corepack enable` | 1 | `EACCES: permission denied, symlink ... -> '/usr/bin/pnpm'` (cannot write system path) |
| 4 | `corepack prepare pnpm@12.21.0 --activate` | 0 | "Preparing pnpm@12.21.0 for immediate activation..." — prepared, but no shim on PATH, `pnpm` still not found |
| 5 | `npm install -g pnpm@12.21.0` | 0 | pnpm installed globally (npm warned about blocked install scripts; worked anyway) → `pnpm --version` = `12.21.0` |
| 6 | `pnpm install --frozen-lockfile` | 0 | First run: "Done in 3.9s using pnpm v12.21.0", devDependencies installed, "Scope: all 27 workspace projects", "✓ Lockfile passes supply-chain policies". Re-run (exit-code capture): "Lockfile is up to date, resolution step is skipped / Done in 27ms". Last lines: `✓ Lockfile passes supply-chain policies (verified 2m ago)` / `Lockfile is up to date, resolution step is skipped` / `Done in 27ms using pnpm v12.21.0` |
| 7 | `pnpm run check:architecture` | 0 | `check-architecture: OK — all invariants hold` |
| 8 | `pnpm run build` | 0 | All `packages/*`, `plugins/*`, `mods/*` tsc builds "Done" |
| 9 | `pnpm run test` | 0 | **0 failures.** Per package: contracts 370 passed (27 files); claude-code-adapter 23 (4); testing 34 (5); core 940 passed + 1 skipped (91 files); mod-sdk 22 (3); plugin-model-router 40 (4); plugin-run-observer 20 (3); plugin-sdlc-guard 96 (4); plugin-secret-guard 161 (8); cli 650 passed + 3 skipped (76 passed + 1 skipped file of 77). Total **2,356 passed / 4 skipped / 0 failed**; `mods/*` ran with `--passWithNoTests` (no test files). Completed well within the 10-minute budget. Last lines of output (cli package tail): `Test Files  76 passed \| 1 skipped (77)` / `Tests  650 passed \| 3 skipped (653)` / `Duration  47.99s` / `Done` |
| 10 | `pnpm run milestones:check` | 0 | `milestone table OK (28 milestones)` |
| 11 | `pnpm run typecheck` | 0 | all workspace `tsc --noEmit` Done |
| 12 | `pnpm run lint` | 0 | `eslint .` — clean, no output |
| 13 | `pnpm run test:tooling` | 0 | node:test on the 4 script test files: 97 tests, 97 pass, 0 fail |
| 14 | Smoke: `node packages/cli/dist/index.js --version` / `learning` / `memory --engineering` (in an empty dir) | 0 / 0 / 0 | `1.18.0`; `kit learning` help prints its 5 subcommands; `kit memory --engineering` → "No matching engineering memory entries." |

I did **not** run the aggregate `pnpm run verify`; I ran every component it chains (steps 7–13) individually, each with exit 0. No command was stopped early; nothing timed out. The documented verification pipeline is therefore green on this baseline (Node 24; note the repo's CI matrix is Node 22/24, and Node 24 here matches one leg).

## 10. Gaps and conflicts relevant to the Shared Memory Platform plan

Factual observations on `main` (no opinions, all traceable):

1. **Two parallel memory stacks are live.** Default `kit memory` reads the legacy `MemoryEntry` store (`.ai-kit/state/memory.json`), while the canonical `EngineeringMemoryEntry` store (`state/engineering-memory.json`) is behind the `--engineering` flag; ADR-0025 (still **Proposed**) stages the consolidation and the migration is copy-only (`kit learning migrate-memory` keeps the original). Any SMP work must state which store it builds on.
2. **State-root migration is incomplete** (`docs/architecture/GLOBAL_ENVIRONMENT-PHASE-2.md` §3): `memory-store.ts`, `experience-collector.ts`, `code-intelligence/snapshot-store.ts` (`.ai-kit/runs`), `workflows/application/persistence.ts`, `skills-install.ts` hardcode `.ai-kit`; `context/project-context.ts` (last-verify reader) and its writer disagree when `KIT_STATE_DIR` is set; `external-mcp/execution-recorder.ts` and `ledger-lock.ts` use paths relative to the **working directory**, not the project root (documented latent bug).
3. **`ExperienceEpisode` is a schema with no producers or consumers.** ADR-0017 says the M13 observer writes episodes on `turn.complete`/`session.end`; the run-observer plugin is in-memory only, writes nothing durable, submits no learning events, and `kit runs` does not exist. The only run record actually produced today is `LearningEvent` (from `kit verify` / `kit learning record` / `kit_learning_record`).
4. **Graduation is fail-closed and currently unreachable in practice**: `minHoldoutRuns` is 100 per side and no hold-out suite of that size exists (fix-corpus has ~12 tasks; issue #46 open), so nothing can graduate, and — because `isExportable` requires `graduated` + delta — nothing can be exported via `kit knowledge export` today.
5. **Sharing has no transport**: bundles are local files with digests; no remote store, no signing, no sync (ADR-0027 explicitly defers all of that to future approved work).
6. **Naming wart**: graduation journal chain `engineering-memory` lives inside `journal/feature-runs/` (acknowledged in ADR-0030).
7. **Architecture gate coverage gap**: `check-architecture.ts`'s per-package allow-list covers only `packages/{contracts,core,cli,testing,claude-code-adapter,mod-sdk}` and the 4 plugins; the `@agentic-mods/*` packages and `mods/*` are not in `PACKAGES` (only the repo-wide SDK-boundary walk covers them).
8. **Doc drift**: AGENTS.md/QUICKSTART say Node ≥20.11.0 vs `engines: >=22`; AGENTS.md's `verify` description omits `milestones:check` and `test:tooling`; CONTRIBUTING's invariant list and verify ordering are older than the actual script; ADR-0029 says "eleven typed tools" but the registry now has 23 (the README-parity test keeps docs honest).
9. **Organization/global memory scopes exist in schema but no writer creates them**; migration writes only `scope: 'project'`.
10. `docs/implementation/` does **not** exist on `main` (spec material lives only on the ignored branch).

## 11. Open questions for the maintainer

1. Will ADR-0025 move to **Accepted**, and when does `MemoryEntry` deprecate? Should SMP treat `state/engineering-memory.json` as the single substrate, and should `kit memory`'s default view switch to the engineering store?
2. Which run record does SMP build on — `LearningEvent` (implemented, privacy-safe, verify-driven) or `ExperienceEpisode` (schema-only, ADR-0017's intent, richer)? Should the unwired `ExperienceEpisode` contract be wired, completed, or retired?
3. Does SMP adopt the existing namespace store (`state/shared/<ns>/entries.json`, imported-as-reference-evidence) as its foundation, or does it introduce a new shared substrate — and does either require amending ADR-0027's "no transport" boundary?
4. Will issue #46's benchmark suite supply ≥100 hold-out runs per side before SMP needs graduation/sharing to work end-to-end? If not, is a different evidence bar acceptable for SMP?
5. Should all new SMP state writers resolve through `kitStateRoot` (and is the Phase-2 P2.1 migration a prerequisite), including fixing the two relative-path external-MCP writers?
6. Is durable run observation (the M13 file-backed collector / `kit runs`) in scope for SMP, given the run-observer currently persists nothing across sessions?
7. Is SMP kit-internal, or an MCP server in ADR-0029's ecosystem portfolio (Wave 1), or a new host-facing surface? This determines which boundary rules bind it.
8. Do `agy` and `gemini` intentionally share the `~/.gemini` directory (both write into it), and should organization-scope memory (schema present, no writers) be activated by SMP?

---

*Audit performed read-only on 2026-12-08; clone of `main` @ `77db5617d89bf6b1748738be92661166a5c77812`.*
