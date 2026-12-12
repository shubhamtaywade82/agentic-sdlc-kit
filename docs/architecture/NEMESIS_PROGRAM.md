---
id: NEMESIS-PROGRAM
title: "NEMESIS Cross-Repository Implementation Program — One Concept, One Owner, Zero Duplication"
version: 1.0.0
schema_version: 1
status: implementation-ready
date: 2026-12-12
owner: nemesis
requires: "NEMESIS-SPEC >= 1.0.0 (read its sections 0-4 first)"
normative_language: "MUST / MUST NOT / SHOULD / MAY per RFC 2119"
core_invariant: "Every concept has exactly one owning repo. All other repos consume it through nemesis-contracts. Consolidation precedes expansion. No repo re-implements another repo's authority."
stack: { node: ">=24", typescript: "ESM strict", pnpm: ">=9", sqlite: "node:sqlite" }
repos:
  new: [nemesis-contracts, nemesis-workspace]
  authority: [agentic-sdlc-kit, agent-memory-kit, ollama-sdk, ci-agent, nexum, agentic-rails-pack]
  composition: [agentic-mods, nexum]
  intelligence: [rails-flow-explorer]   # consumed as-is; zero required changes
  infrastructure: [npm-release-kit, engineering-workflows]  # reused, not rebuilt
  prompt_layer: [ruby-agent-skills, node-agent-skills, react-agent-skills, claude-config]
id_namespaces: [RP, CD, DEP, CT, TOP, HS, XT, W, ENF]
validation: "DAG acyclic; 31/31 SPEC tasks covered by 37 execution rows; wave ordering valid (2026-12-12)"
---

# NEMESIS PROGRAM — Cross-Repository Execution Contract

> Machine-readable companion to NEMESIS-SPEC. Defines repo authorities, the dependency DAG,
> shared contracts, consolidation directives, handshake-gated waves, and the agent runbook.
> SPEC IDs (`T*.*`, `G-*`, `POL-*`, `DOD-*`, `CI-*`) remain authoritative; this file adds
> `RP-*`, `CD-*`, `DEP-*`, `CT-*`, `TOP-*`, `HS-*`, `XT-*`, `ENF-*` and maps every SPEC task to exactly one owner.

---

## 0. How the coding agent MUST consume this program

1. Load order: `NEMESIS_SPEC.md` §0–4 → this file §1–4 → the owner-repo brief (§6) for the selected task → the task row (§8).
2. Select work ONLY from the wave table (§8). A task is runnable only when every upstream handshake (`HS-*`) is published. If none is runnable: report `BLOCKED(missing handshake)` — NEVER improvise upstream code inside a downstream repo.
3. One repo per PR. Cross-repo changes are separate PRs sequenced by handshakes. A contract change is ALWAYS a `nemesis-contracts` PR first; local shims, vendored copies and "temporary" re-declarations are forbidden.
4. Before modifying any repo: inventory it (entry points, existing engines, existing adapters, `.ai-kit/project.yml`, test layout). Record the inventory in the PR. Do not assume contents from names.
5. Every PR carries: SPEC refs, PROGRAM task ID, owner repo, allowed paths, handshake in/out, proving tests, DOD subset, and the ENF checks it must pass.
6. Deletion is work. Consolidation directives (§2) remove duplicated logic BEFORE new features are added on top of it.
7. Honor SPEC stop conditions: missing policy/evidence/approval ⇒ `BLOCKED` / `NO_GO`. Never stub a gate to make a wave pass.
8. `rails-flow-explorer` is consumed over its existing protocols. The agent MUST NOT modify it for this program unless a future amendment explicitly adds an RFE task.

---

## 1. Constellation and authority registry

### 1.1 Repos in scope

| Repo | Role | Publish | NEMESIS responsibility |
|---|---|---|---|
| `nemesis-contracts` (NEW) | Leaf contracts | `@nemesis-oss/nemesis-contracts` | Schemas, port interfaces, enums, canonical fingerprint, ID rules. Zero sibling deps. |
| `agentic-sdlc-kit` | Control plane | `@nemesis-oss/agentic-sdlc-kit` | State machine, gates, policy, evidence, verification planning, review, readiness, DAG/ownership, context planner, checkpoints, routing decisions, `createNemesis` factory, general profile. |
| `agent-memory-kit` | Knowledge | `@nemesis-oss/agent-memory-kit` | Durable memory storage/retrieval; implements `MemoryPort`. |
| `ollama-sdk` | Provider | `@nemesis-oss/ollama-sdk` (+ `/adapter`) | Provider IO; `/adapter` implements `ModelPort`. Core stays provider-pure. |
| `ci-agent` | CI authority | `@nemesis-oss/ci-agent` (+ `/adapter`) | Executes `VerificationPlan`, emits `RunResult`, GitHub PR/checks; implements `CiPort`. Absorbs the kit-internal CI duplicate (CD-01). |
| `nexum` | Durable orchestration | `@nemesis-oss/nexum` (+ `/adapter`) | Schedulers, evolution runner, worktrees, agent processes, cross-session resume; implements `OrchestrationPort`. Existing kit adapter is aligned, not rebuilt. |
| `agentic-rails-pack` | Rails domain pack | `@nemesis-oss/agentic-rails-pack` | Rails `ProfilePack` (impact rules, commands, conventions, thresholds) + RFE discovery adapter. Inventory first (XT-R1 step 0). |
| `agentic-mods` | Claude composition root | private (global install) | Hooks, commands, tool offer/governance wiring, UI/theme owner, approval UI, telemetry capture. Zero engine logic (CD-02). |
| `rails-flow-explorer` | Repository intelligence | standalone (existing) | FeatureGraph, `rfe_*` MCP tools, loopback API, snapshot cache. UNCHANGED. |
| `nemesis-workspace` (NEW) | Dev meta | private | pnpm workspace links, cross-repo ENF CI, E2E proofs. Zero product code. |
| `npm-release-kit` | Release infra | existing | The ONLY publishing path for all packages (CI-13 provenance). Reused. |
| `engineering-workflows` | CI infra | existing | Reusable Node/Ruby/security/audit workflows; workspace and repo CI compose them. Reused. |
| `ruby/node/react-agent-skills`, `claude-config` | Prompt layer | existing | Agent-facing knowledge. Reference pack-owned data; never restate it (CD-04). |

Out of scope (agent MUST NOT touch): `crypto-trading-agent`, domain SDKs (`binance-sdk`, `coindcx-sdk`, `dhanhq-sdk`, `contractful-ts`), `zai-ci-bridge`, RailsForge, `agentic-runtime`, `agent-runtime` (nexum may use them internally as-is). Adding any repo requires an append-only PROGRAM amendment.

### 1.2 Authority registry (single-writer concepts)

| ID | Concept | Sole owner | Consumers (via) | Forbidden elsewhere |
|---|---|---|---|---|
| RP-01 | Schemas, enums, IDs, fingerprint algorithm | nemesis-contracts | all (import) | Re-declaring `nemesis://schema/*`, state/risk/verdict enums, fingerprint serialization |
| RP-02 | Workflow states, transitions, gates | agentic-sdlc-kit | mods, nexum (engine API) | Local state machines, gate predicates, advance logic |
| RP-03 | Policy/risk decisions, strictness, redaction (POL-01..12) | agentic-sdlc-kit | mods, nexum, ci-agent (`policy.decide`) | Verdict logic, secret-regex scanners, ceiling checks |
| RP-04 | Evidence stamping, freshness, RunResult→EV | agentic-sdlc-kit | ci-agent (emits RunResult), mods/nexum (read) | Second stamping/freshness implementation |
| RP-05 | Verification planning + impact selection engine | agentic-sdlc-kit | ci-agent (executes plan), packs (supply rules) | Fixed generic command lists; re-planning in CI |
| RP-06 | Review management, readiness verdicts | agentic-sdlc-kit | mods, nexum, ci-agent | Local GO/NO_GO computation |
| RP-07 | DAG, ownership map, POL-12 arbitration | agentic-sdlc-kit | nexum (worktrees obey map), mods | Ownership decisions outside the map |
| RP-08 | Context tiers, compaction invariants | agentic-sdlc-kit | mods (host hooks call planner) | Ad-hoc prompt assembly in mods/skills |
| RP-09 | Checkpoint store (SQLite), resume | agentic-sdlc-kit | mods, nexum (trigger/restore) | Parallel state stores |
| RP-10 | Durable memory persistence/retrieval | agent-memory-kit | kit (`MemoryPort`), nexum (via kit) | Writing memory records outside the port; persisting unverified claims |
| RP-11 | Provider IO (auth/stream/retry/parse) | ollama-sdk | kit routing decides; roots wire `/adapter` | Provider code in kit/mods/nexum; routing in the SDK |
| RP-12 | CI execution + GitHub integration | ci-agent | kit (`CiPort`), nexum | A second CI runner (incl. kit-internal `tools/ci-agent`, CD-01) |
| RP-13 | Durable scheduling, evolution runner, worktree lifecycle | nexum | kit (`OrchestrationPort`), mods (delegation) | Session timers as durable jobs; worktree management elsewhere |
| RP-14 | Claude hooks/commands/tool-offer/UI/theme/approval UI/telemetry capture | agentic-mods | Claude host | Engine logic in mods (CD-02); a second theme owner; NEMESIS dashboards inside RFE |
| RP-15 | Rails impact rules, commands, conventions, RFE adapter | agentic-rails-pack | kit (ProfilePack), mods/nexum (activate) | Rails command lists in kit general profile, skills, or mods |
| RP-16 | FeatureGraph, `rfe_*` tools, loopback API, snapshot cache | rails-flow-explorer | rails-pack (protocol) | Importing RFE internals; treating its cache as engineering memory or its provenance as EV evidence |
| RP-17 | Publishing/provenance | npm-release-kit | all published repos | Bespoke publish scripts |
| RP-18 | Reusable CI workflows | engineering-workflows | all repos + workspace | Forked workflow copies |

Disambiguation (normative): RFE evidence kinds (`rails_metadata`, `source_reference`, `static_analysis`, `runtime_observation`) and confidence tiers (`explicit`, `inferred`, `observed`) are DISCOVERY provenance. They feed `TaskImpactReport` and risk hints. They MUST NEVER be emitted as `nemesis://schema/evidence/1` records. RFE's SQLite snapshot cache is a product cache, not `agent-memory-kit` storage.

---

## 2. Consolidation directives (prerequisites — deletion before expansion)

Evidence basis: the 2026-12-05 ecosystem inventory found (a) two CI-agent implementations, (b) duplicated workflow/TDD orchestration between kit and mods, (c) kit-onboarded projects using `.ai-kit/project.yml`, (d) an existing `ECOSYSTEM-SYNC-PLAN.md` in the kit.

| ID | Directive | Owner(s) | Action | Proving check | Wave |
|---|---|---|---|---|---|
| CD-01 | One CI authority | agentic-sdlc-kit + ci-agent | Standalone `ci-agent` is THE CI product. Retire kit-internal `tools/ci-agent` (`@agentic-sdlc-kit/ci-agent`) or reduce it to a thin `CiPort` consumer. Migrate any unique capability (e.g., Ollama connectivity check) to `ci-agent` or `ollama-sdk` first. | `dup.ci.test.ts`: kit contains no CI execution/GitHub logic; internal package exports only port consumption | W0 decision, W1 execution |
| CD-02 | Mods are adapters | agentic-mods | Delete local workflow/TDD/evidence/gate orchestration; replace with kit engine calls. Deletion-heavy PR series before T1.2m. | mods `architecture.boundaries.test.ts` forbids local engines; ENF-05 | W3 (first rows) |
| CD-03 | State layout alignment | agentic-sdlc-kit | Adopt existing `.ai-kit/project.yml` as the Git-tracked project profile. SPEC §13.1 `.agentic/` is LOGICAL; physical runtime state lives in the global root (TOP-02). Publish the mapping table (§7.2). | `state.layout.test.ts`: no runtime artifacts written into target repos | W1 (with T1.4) |
| CD-04 | Skills ≠ packs | ruby/node/react-agent-skills, claude-config | Prompt-layer knowledge references pack-owned command/gate data by name; never restates command lists, gate tables or policy verdicts. | ENF-10 grep across skills repos | W2 (XT-P1) |
| CD-05 | Sync plan alignment | agentic-sdlc-kit | Append an amendment to `docs/roadmap/ECOSYSTEM-SYNC-PLAN.md` referencing NEMESIS-PROGRAM as the cross-repo execution authority. | Doc diff is append-only; references resolve | W0 |

---

## 3. Dependency DAG (code imports)

```text
                    nemesis-contracts            (leaf; zero sibling deps)
                          ▲
      ┌───────────┬───────┼───────────┬──────────────┬──────────────┐
      │           │       │           │              │              │
 agentic-sdlc-kit │  agent-memory-kit ollama-sdk  ci-agent   agentic-rails-pack
      ▲           │       ▲           ▲   ▲          ▲              ▲
      │           │       │           │   │          │              │
      │           └───────┴───────────┘   │          │              │
      │                 nexum ────────────┴──────────┴──────────────┘
      │                   ▲
      └───────────────────┤ (adapter subpath only)
                    agentic-mods ──► kit, rails-pack, memory-kit,
                                     ollama-sdk/adapter, ci-agent/adapter,
                                     nexum/adapter, contracts

 rails-flow-explorer: NO nemesis imports. Consumed via MCP stdio (primary)
                      or loopback HTTP (fallback) by agentic-rails-pack.
 nemesis-workspace:   dev links only; zero product imports.
```

### 3.1 DEP rules (enforced by ENF-01)

| ID | Rule |
|---|---|
| DEP-01 | `agentic-sdlc-kit` imports ONLY `nemesis-contracts` (+ Node builtins). Zero Claude, zero sibling runtimes. |
| DEP-02 | `agent-memory-kit`, `ollama-sdk` (core), `ci-agent`, `agentic-rails-pack` import ONLY `nemesis-contracts`. Adapter subpaths (`/adapter`) may additionally import their own core. |
| DEP-03 | Composition roots (`agentic-mods`, `nexum`) may import kit + contracts + specialist packages/subpaths. They contain wiring and host glue only. |
| DEP-04 | `agentic-mods` → `nexum` is allowed ONLY via `nexum/adapter` (OrchestrationPort). `nexum` MUST NOT import mods. |
| DEP-05 | No repo imports `agentic-mods` or `nemesis-workspace`. No cycles anywhere. |
| DEP-06 | `rails-flow-explorer` imports no NEMESIS package; NEMESIS repos never import RFE internals — protocol only. |
| DEP-07 | Kit never spawns processes directly; all execution flows through `ProcessPort` supplied by the host (mods `$.process`, nexum argv, ci-agent runner). This keeps SPEC §12.3 coverage structural. |
| DEP-08 | Provider adapters contain zero routing decisions; kit contains zero provider IO. |

---

## 4. nemesis-contracts (CT exports)

Single source for every shared shape. Zero sibling deps; `zod` allowed. Node >= 24, ESM.

| ID | Export | Contents |
|---|---|---|
| CT-01 | Schemas (SPEC) | `task-contract/1`, `evidence/1`, `checkpoint/1`, `agent-result/1` — verbatim from SPEC §7.1.1, §9.3, §13.4, §15.3 |
| CT-02 | Schemas (new) | `task-impact-report/1`, `verification-plan/1`, `run-result/1`, `finding/1`, `approval/1` |
| CT-03 | Enums/IDs | States `ST-*`, gates `G-*`, risks `R0–R4`, severities `P0–P3`, verdicts, strictness modes, task types; ID patterns (`NEM-`, `EV-`, `EV` fingerprint regex) |
| CT-04 | `computeFingerprint(paths, hashes)` | SPEC §9.4 canonical serialization incl. `DELETED` marker. THE only implementation. |
| CT-05 | Port interfaces | `ProcessPort`, `ClockPort`, `MemoryPort`, `ModelPort`, `CiPort`, `RepositoryIntelligencePort`, `OrchestrationPort`, `ProfilePack` |
| CT-06 | `VerificationPlan` / `RunResult` | Plan: ordered checks `{id, argv, cwd, relevant_paths, required, timeout}`. RunResult: `{check_id, exit_code, head_sha, file_hashes, started_at, completed_at, output_ref}`. Kit stamps EV from RunResult; CI parity is structural (plan produced == plan executed). |

Port sketches (normative signatures; refine in XT-C1):

```ts
export interface ProcessPort { run(argv: string[], opts: { cwd: string; timeout_ms: number }): Promise<RunResult>; }
export interface ClockPort { now(): string; after(ms: number, fn: () => void): { cancel(): void }; }
export interface MemoryPort { recall(q: MemoryQuery): Promise<MemoryRecord[]>; commit(r: VerifiedMemoryRecord): Promise<void>; }
export interface ModelPort { complete(req: ModelRequest): Promise<ModelResponse>; } // usage telemetry included
export interface CiPort { execute(plan: VerificationPlan, ctx: CiContext): Promise<RunResult[]>; prStatus(ref: string): Promise<PrStatus>; }
export interface RepositoryIntelligencePort { impact(req: ImpactRequest): Promise<TaskImpactReport>; }
export interface OrchestrationPort { delegate(task: DelegatedTask): Promise<StructuredResult>; resume(checkpoint_ref: string): Promise<void>; }
export interface ProfilePack { id: string; stack: string; impactRules: ImpactRule[]; commands: CommandTemplates; significance: Thresholds; conventions: string[]; }
```

Versioning: semver. Breaking schema change ⇒ new `$id` `/2` with a dual-read window; consumers declare a supported range; workspace CI runs the min/latest matrix (CI-06 analog). Only contracts PRs may change `$id`s (ENF-02).

---

## 5. Composition and wiring

### 5.1 Factory (kit-owned; the only wiring logic)

```ts
// agentic-sdlc-kit
export function createNemesis(deps: {
  process: ProcessPort; clock: ClockPort; memory: MemoryPort; model: ModelPort;
  ci: CiPort; intel: RepositoryIntelligencePort; orchestration?: OrchestrationPort;
  profile: ProfilePack; stateRoot: string;           // TOP-02 global root
}): Engine; // advance, decide, plan, verify, review, assess, checkpoint, resume, context, telemetry
```

Roots supply implementations; they never re-implement engine behavior.

| Port | mods (interactive) | nexum (durable) |
|---|---|---|
| ProcessPort | `$.process.run` (governed) | argv child processes (governed by kit policy) |
| ClockPort | `$.clock` (session monitors only) | durable scheduler clocks |
| MemoryPort | `agent-memory-kit` | `agent-memory-kit` |
| ModelPort | `ollama-sdk/adapter` + Claude via host | `ollama-sdk/adapter` |
| CiPort | `ci-agent/adapter` | `ci-agent/adapter` |
| RepositoryIntelligencePort | `agentic-rails-pack` RFE adapter (Rails) / general profile fallback | same |
| OrchestrationPort | `nexum/adapter` | native (self) |
| ProfilePack | rails-pack when `.ai-kit/project.yml` declares Rails; else kit general | same |

### 5.2 RFE integration rules (rails-pack adapter)

1. Primary transport: MCP stdio to the globally installed `rfe-mcp` (existing `scripts/install-mcp.sh` topology). The adapter MUST enumerate tools via MCP `list_tools` at runtime — never hardcode the `rfe_*` names or count.
2. Fallback: loopback HTTP `127.0.0.1:4310` honoring the existing auth flow (`/api/session` per-boot token, `x-rfe-token` header, strict origin allowlist). No auth bypass.
3. RFE is read-only and never writes target repos; the adapter inherits that guarantee and adds no write paths.
4. Mapping: FeatureGraph → `TaskImpactReport` (CT-02). Confidence tiers inform risk hints only. Provenance stays discovery-grade (RP-16 disambiguation).
5. Governance: mods wraps every `rfe_*` MCP call through the kit policy (MCP route, SPEC §12.3) and stage-sensitive `tool.offer` (SPEC §8.2). Read-only profile strips nothing from RFE (already R0) but strips all mutation tools around it.

---

## 6. Owner-repo briefs

Each brief: owns / MUST NOT contain / consumes / exposes / exit. Tasks and tests are in §8.

### 6.1 nemesis-contracts (NEW)
Owns CT-01..06. MUST NOT contain engines, IO, or sibling imports. Exposes typed subpaths (`/schemas`, `/ports`, `/fingerprint`, `/enums`). Exit: XT-C1 tests green; HS-01 published via npm-release-kit.

### 6.2 agentic-sdlc-kit
Owns RP-02..09 + general ProfilePack + factory + SQLite checkpoint store (`node:sqlite`). MUST NOT contain Claude imports, provider IO, CI execution, Rails command lists, memory persistence, process spawning. Consumes contracts only. Exit: PH-1/PH-2 criteria; CD-01/CD-03 executed; ENF-01/03/04/05/06 pass.

### 6.3 agent-memory-kit
Owns RP-10; implements `MemoryPort` directly. MUST NOT decide verification, gates, or promotion eligibility (kit decides; memory persists `VerifiedMemoryRecord` only). Rejects secrets/transcripts at the boundary. Exit: XT-M1 + T4.1 integration green.

### 6.4 ollama-sdk
Core stays provider-pure (existing consumers unaffected). NEW `/adapter` subpath implements `ModelPort` incl. usage telemetry. MUST NOT route workloads or scan secrets (kit policy already ran upstream). Exit: T4.4 `provider.adapter.test.ts`.

### 6.5 ci-agent
Owns RP-12; implements `CiPort`; executes `VerificationPlan` exactly; emits `RunResult` with `file_hashes`; GitHub PR/checks/findings. Absorbs CD-01 migrants. MUST NOT re-plan checks, stamp EV, or compute readiness. Exit: T1.3c parity + T6.1.

### 6.6 nexum
Owns RP-13; aligns its EXISTING kit adapter to `OrchestrationPort` (inventory first; do not rebuild). Worktree lifecycle obeys kit ownership map; evolution runner obeys kit bounds/scoring. MUST NOT own gate decisions, evidence, or memory writes. Exit: T3.5 handoff + T6.5 evolution PR.

### 6.7 agentic-rails-pack
Step 0: inventory current contents (unknown to this program; record in PR). Owns RP-15: Rails `ProfilePack` (SPEC §9.1 Rails rows; rspec/rubocop/brakeman/bundle-audit templates; significance defaults) + RFE adapter (§5.2). MUST NOT contain workflow/gates/evidence logic or import RFE internals. Consumes contracts; references ruby-agent-skills knowledge without copying command tables. Exit: XT-R1/R2 green against a real Rails repo with RFE installed.

### 6.8 agentic-mods
Owns RP-14. CD-02 deletions first. Wires factory (§5.1); governance hooks call `engine.decide` and map verdicts to host responses; approval UI events write kit approvals; telemetry capture feeds `engine.telemetry`. Single theme owner. MUST NOT contain engines (ENF-05), a second fingerprint, or secret scanners. Exit: PH-5 criteria + interactive NEM-001 proof.

### 6.9 rails-flow-explorer
ZERO required changes. Consumed via §5.2. Its workbench UI is RFE's own product surface (not a NEMESIS dashboard; RP-14 exempt). Planned YARD/annotate/codegraph/docs_coverage extensions remain RFE-roadmap, out of program scope.

### 6.10 nemesis-workspace (NEW)
pnpm-workspace linking sibling checkouts; build/test orchestration in DAG order; cross-repo ENF CI (§9) composing engineering-workflows; E2E proof harness (§10). Zero product code, zero published artifacts.

---

## 7. Topology, state, and installation (TOP)

| ID | Rule |
|---|---|
| TOP-01 | All tooling installs globally (`~/.local/share/<tool>`); mods registered in Claude globally; RFE via its existing `install-mcp.sh`. Target project repos receive NO tool artifacts. |
| TOP-02 | Runtime state root: `~/.local/share/nemesis/projects/<project_id>/` where `project_id = sha1(git_remote_url || abs_repo_path)`. Contains `state.db`, `evidence/`, `runs/`, `logs/`, `cache/`. |
| TOP-03 | In-repo, Git-tracked, deliberate ONLY: `.ai-kit/project.yml` (existing kit convention) and opted-in durable docs (ADRs/standards). Everything else in SPEC §13.1 is logical and maps to TOP-02. |
| TOP-04 | SPEC §13.1 logical→physical mapping: `config/`→`.ai-kit/project.yml` + global policy file; `tasks|plans|evidence|reviews|runs|logs/`→TOP-02 subpaths; `decisions/`→repo `docs/adr/` only when opted in, else TOP-02. |
| TOP-05 | Publishing exclusively via npm-release-kit (provenance, CI-13). CI exclusively composes engineering-workflows. |
| TOP-06 | During EXECUTION, writes into the target repo are product code inside the task contract only — never tool state, caches, or logs (POL-02 + CD-03 tests). |

---

## 8. Waves, handshakes, and the master task table

### 8.1 Handshakes (published artifacts that unlock downstream work)

| HS | Artifact | Producer wave |
|---|---|---|
| HS-01 | `nemesis-contracts@0.1` (CT-01..06) | W0 |
| HS-02 | `agentic-sdlc-kit@0.1` engine (gates, policy, state, evidence, verification, review, readiness, factory) | W1 |
| HS-04 | `agent-memory-kit` MemoryPort impl | W2 |
| HS-05 | `ollama-sdk/adapter` | W2 |
| HS-06 | `ci-agent/adapter` + plan executor | W2 |
| HS-07 | `agentic-rails-pack@0.1` (profile + RFE adapter) | W2 |
| HS-08 | mods governance + commands + approval UI (interactive proof ready) | W3 |
| HS-09 | `nexum/adapter` OrchestrationPort + handoff | W4 |
| HS-10 | context/memory services (tiers, compaction, promotion, telemetry sink) | W5 |
| HS-11 | evolution pipeline | W6 |

### 8.2 Master table (every SPEC task appears exactly once; splits keep parent acceptance)

| Task | Owner repo | Wave | Upstream | Proving tests (SPEC §20 unless noted) |
|---|---|---|---|---|
| XT-W1 workspace scaffold | nemesis-workspace | W0 | — | `workspace.build-order.test.ts` |
| XT-C1 contracts package | nemesis-contracts | W0 | — | `contracts.schemas.test.ts`, `fingerprint.canonical.test.ts` |
| CD-05 sync-plan amendment | agentic-sdlc-kit | W0 | — | append-only doc check |
| CD-01 CI consolidation decision | kit + ci-agent | W0 | — | migration plan recorded; capability inventory |
| T1.1 gate fail-closed | agentic-sdlc-kit | W1 | HS-01 | `gate.missing.test.ts`, `gate.invalid.test.ts` |
| T1.4 durable state + freshness (+CD-03) | agentic-sdlc-kit | W1 | HS-01 | `evidence.staleness.test.ts`, `state.recovery.test.ts`, `state.layout.test.ts` |
| T2.1 TaskContract validation | agentic-sdlc-kit | W1 | HS-01 | `contract.schema.test.ts`, `contract.amendment.test.ts` |
| T2.2 state machine + checkpoints | agentic-sdlc-kit | W1 | HS-01 | `workflow.transitions.test.ts` |
| T1.2k policy engine (POL-01..12, strictness) | agentic-sdlc-kit | W1 | HS-01 | `policy.rules.test.ts`, `policy.strictness.test.ts` |
| T2.4 DAG + ownership | agentic-sdlc-kit | W1 | HS-01 | `dag.ownership.test.ts` |
| T2.5 TDD + impact engine (general profile) | agentic-sdlc-kit | W1 | HS-01 | `tdd.red.test.ts`, `verify.impact.test.ts` |
| T2.6 review + readiness | agentic-sdlc-kit | W1 | HS-01 | `review.independence.test.ts`, `release.verdict.test.ts` |
| T2.3 discovery engine (port-based) | agentic-sdlc-kit | W1 | HS-01 | `discovery.profile.test.ts` (fake intel port) |
| T1.5k chaos/resume harness | agentic-sdlc-kit | W1 | HS-01 | `recovery.resume.test.ts` |
| CD-01 execution (retire internal CI) | agentic-sdlc-kit | W1 | HS-01 | `dup.ci.test.ts` |
| XT-M1 MemoryPort impl (T4.1 persistence) | agent-memory-kit | W2 | HS-01 | `memory.port.test.ts`, `memory.promotion.test.ts` (rejection paths) |
| T4.4 / XT-O1 ModelPort adapter | ollama-sdk | W2 | HS-01 | `provider.adapter.test.ts` |
| T1.3c / XT-CI1 plan executor + RunResult | ci-agent | W2 | HS-01, HS-02 | `ci.parity.test.ts` (plan produced == executed) |
| XT-R1 Rails ProfilePack (inventory first) | agentic-rails-pack | W2 | HS-01 | `rails.profile.test.ts` |
| XT-R2 RFE discovery adapter | agentic-rails-pack | W2 | HS-01 | `rfe.adapter.test.ts` (live RFE, tool introspection, auth flow) |
| XT-P1 / CD-04 skills alignment | skills + claude-config | W2 | HS-07 | ENF-10 grep |
| CD-02 mods engine deletion | agentic-mods | W3 | HS-02 | mods `architecture.boundaries.test.ts` |
| T1.2m 8-route governance coverage | agentic-mods | W3 | HS-02, HS-06, HS-07 | `policy.pathways.test.ts` |
| T1.5m hook-crash injection | agentic-mods | W3 | HS-02 | `recovery.resume.test.ts` (host side) |
| T3.2 agent.spawn wiring | agentic-mods | W3 | HS-02 | `agents.spawn.test.ts` |
| T4.5m turn.step telemetry capture | agentic-mods | W3 | HS-02 | `telemetry.usage.test.ts` (capture) |
| XT-R3 RFE MCP governance + stage offer | agentic-mods | W3 | HS-07 | `rfe.governance.test.ts` |
| T5.1 commands → engine ops | agentic-mods | W3 | HS-02 | `commands.registry.test.ts` |
| T5.2 single theme owner | agentic-mods | W3 | HS-02 | `theme.owner.test.ts` |
| T5.3 dashboards (blockers first) | agentic-mods | W3 | HS-02 | `ui.dashboard.test.ts` |
| T5.4 approval UI as governance | agentic-mods | W3 | HS-02 | `ui.approval.test.ts` |
| T5.5 /nemesis doctor | agentic-mods | W3 | HS-02 | `diag.doctor.test.ts` |
| T1.3w CI wiring via engineering-workflows | nemesis-workspace | W3 | HS-06 | `ci.parity.test.ts` (workflow side) |
| T3.1 role/delegation contracts | agentic-sdlc-kit | W4 | HS-08 | `agents.roles.test.ts` |
| T3.4 structured-result ingestion | agentic-sdlc-kit | W4 | HS-08 | `agents.result.test.ts` |
| T3.3k worktree-aware ownership | agentic-sdlc-kit | W4 | HS-08 | `dag.ownership.test.ts` (worktree cases) |
| XT-N1 OrchestrationPort alignment | nexum | W4 | HS-02, HS-08 | `nexum.port.test.ts` (existing adapter inventory first) |
| T3.3n worktree lifecycle | nexum | W4 | HS-02 | `agents.worktree.test.ts` |
| T3.5 cross-session handoff | nexum | W4 | HS-09 prereq rows | `nexum.handoff.test.ts` |
| T4.2 tiers + budgets | agentic-sdlc-kit | W5 | HS-04, HS-05, HS-08 | `context.tiers.test.ts` |
| T4.3 compaction invariants | agentic-sdlc-kit | W5 | HS-08 | `context.compaction.test.ts` |
| T4.1 promotion pipeline (kit side) | agentic-sdlc-kit | W5 | HS-04 | `memory.promotion.test.ts` (eligibility) |
| T4.5k telemetry sink + routing | agentic-sdlc-kit | W5 | HS-08 | `telemetry.usage.test.ts` (sink/routing) |
| T6.2k audit categories engine | agentic-sdlc-kit | W6 | HS-09, HS-10 | `evolution.audit.test.ts` |
| T6.3k scoring + dedupe engine | agentic-sdlc-kit | W6 | HS-09, HS-10 | `evolution.dedupe.test.ts` |
| T6.4k bounds enforcement | agentic-sdlc-kit | W6 | HS-09, HS-10 | `evolution.bounds.test.ts` |
| T6.1 GitHub integration | ci-agent | W6 | HS-06 | `ci.github.test.ts` |
| T6.2n scheduler/runner | nexum | W6 | HS-09, HS-10 | `evolution.audit.test.ts` (runner side) |
| T6.5 / XT-E1 evolution PR loop | nexum | W6 | HS-06, HS-09, HS-10 | `evolution.pr.test.ts` |

W1 intra-repo order: T1.1 → T1.4 → T2.1 → T2.2 → T1.2k → T2.4 → T2.5 → T2.6 → T2.3 → T1.5k → CD-01 exec.

---

## 9. Duplication-prevention enforcement (ENF)

Run per-repo in CI and cross-repo in nemesis-workspace (compose engineering-workflows; publish via npm-release-kit).

| ID | Check | Mechanism |
|---|---|---|
| ENF-01 | Import-graph allowlist per repo (DEP-01..08) | `architecture.boundaries.test.ts` in every repo (same pattern as the owner's existing hexagonal import-graph tests) |
| ENF-02 | Single schema source | Only contracts declares `nemesis://schema/`; workspace grep across checkouts |
| ENF-03 | Single fingerprint impl | `computeFingerprint` defined only in contracts; callers import it |
| ENF-04 | Single state/verdict enums | State literals (e.g. `RELEASE_READINESS`) only in contracts (+ test fixtures) |
| ENF-05 | Single policy authority | Verdict-producing logic only in kit; mods maps verdict→host response; no second ceiling/strictness logic |
| ENF-06 | Single redaction impl | Secret-pattern scanners only in kit (POL-03); adapters receive already-governed payloads |
| ENF-07 | Single CI runner | CI execution/GitHub logic only in ci-agent; kit-internal duplicate absent (CD-01) |
| ENF-08 | Single memory writer | Memory persistence only via agent-memory-kit `MemoryPort` |
| ENF-09 | Single theme owner | `$.theme.set` only in the mods shell owner |
| ENF-10 | Skills contain no deterministic tables | No command lists/gate tables/policy verdicts in skills repos; references to packs only |
| ENF-11 | Contracts compat matrix | kit + adapters tested against contracts min/latest supported versions (CI-06 analog) |
| ENF-12 | Target-repo cleanliness | E2E asserts zero tool artifacts written into target repos (TOP-01/06, CD-03) |

---

## 10. Agent runbook (deterministic)

```text
select_task():
  ready = rows where all upstream HS published AND owner repo clean AND wave open
  if ready empty: report BLOCKED(missing_handshake) with the exact HS ids; STOP
  pick lowest wave, then table order (W1 uses intra-repo order)

execute(task):
  inventory owner repo (entry points, engines, adapters, .ai-kit/project.yml, tests)
  read SPEC refs + PROGRAM brief; assert allowed_paths; forbid all others
  if a shared shape must change: STOP; open a nemesis-contracts task first (no local shim)
  write proving tests first (PR-04); implement minimal change; deletions where CD applies
  run repo tests + architecture.boundaries.test.ts + applicable ENF
  open PR (template below); on merge publish handshake via npm-release-kit
  record checkpoint; report honestly (changed/passed/remains/NOT verified)

stop_conditions: missing policy/evidence/approval, corrupt state, cycle detected,
  ENF violation, handshake absent => BLOCKED or NO_GO per SPEC; never bypass.
```

PR template (required fields): `spec_refs`, `program_task`, `owner_repo`, `allowed_paths`, `handshake_in`, `handshake_out`, `proving_tests`, `dod_subset`, `consolidation_check`, `inventory_summary`.

---

## 11. Acceptance and program exit

| Proof | When | Acceptance |
|---|---|---|
| Interactive NEM-001 (Rails auth) | after W3 | Real Rails repo + installed RFE: intake→GO with rails-pack discovery, fresh EV, independent review, recorded approvals, honest report; all DOD-* satisfied or explicit N/A; ENF-12 clean |
| Durable resume | after W4 | Same contract interrupted in Claude, resumed under nexum from checkpoint; same failed gate re-evaluated; no assumed success |
| Evolution PR | after W6 | Scheduled tick → scored, deduped, bounded candidate → worktree → full loop → reviewable PR with evidence; human/CI approval recorded; learning promoted |

Program exit: all 31 SPEC tasks closed via their execution rows; CD-01..05 executed; ENF-01..12 green in workspace CI; SPEC PH-1..6 exit criteria asserted; zero duplicated authorities (registry §1.2 holds); `rails-flow-explorer` unchanged.

---

## 12. Appendix — ID index, evidence, assumptions

ID index: RP-01..18 (§1.2) · CD-01..05 (§2) · DEP-01..08 (§3.1) · CT-01..06 (§4) · TOP-01..06 (§7) · HS-01..11 (§8.1) · XT-* (§8.2) · ENF-01..12 (§9) · waves W0..W6 (§8). SPEC namespaces remain per SPEC Appendix C.

Evidence basis (2026-12-12): 2026-12-05 ecosystem inventory (dual CI implementations incl. kit-internal `tools/ci-agent`; kit↔mods workflow/TDD duplication; `.ai-kit/project.yml` onboarding convention; `ECOSYSTEM-SYNC-PLAN.md`; nexum's existing kit adapter; ollama-sdk shared by nexum/ci-agent; npm-release-kit and engineering-workflows as shared infra). RFE facts from owner records: read-only, `rfe_*` MCP tools, loopback `127.0.0.1:4310` with per-boot token via `/api/session` + `x-rfe-token` + origin allowlist, FeatureGraph confidence/evidence kinds, global standalone install, never writes target repos.

Assumptions (agent MUST resolve by inventory, not guess): current contents of `agentic-rails-pack` (XT-R1 step 0); exact `rfe_*` tool names/count (runtime `list_tools`); nexum adapter surface (XT-N1 step 0); kit-internal CI unique capabilities (CD-01 inventory).

Validation at authoring: dependency DAG acyclic; 31/31 SPEC tasks covered by 37 execution rows; cross-wave handshake ordering valid; RFE import count 0.

Revision rule: append-only amendments; any new repo, authority transfer, or RFE change requires an explicit amendment PR to this file before implementation.

---

## 13. Amendment A-001 (2026-12-12) — RP-01 owner is the kit's existing contracts package

Decision: `nemesis-contracts` (the new repo proposed in §1.1) is **dropped** from this program.
RP-01 (schemas, enums, IDs, fingerprint algorithm) is owned by `agentic-sdlc-kit/packages/contracts`,
published as `@agentic-sdlc-kit/contracts` — an existing zero-dependency leaf, already enforced
by the kit's architecture invariant "contracts imports nothing from sibling packages".

Rationale: one contracts authority already exists. Creating a second published leaf to re-home
it duplicates publishing infrastructure, splits versioning, and forces a consumer migration,
with no capability gain. Downstream repos consume the already-published
`@agentic-sdlc-kit/contracts` npm package; the kit remains the single versioning point
(kit releases version contracts).

Mapped consequences (normative):

- DEP-01 (kit imports only contracts + Node builtins) is unchanged in effect: kit packages
  import `@agentic-sdlc-kit/contracts` within the same repo.
- DEP-02 becomes: `agent-memory-kit`, `ollama-sdk` (core), `ci-agent`, `agentic-rails-pack`
  import ONLY the published `@agentic-sdlc-kit/contracts`. Adapter subpaths (`/adapter`) may
  additionally import their own core.
- CT-01..06 exports land in `packages/contracts` (typed subpaths may be added there; no new repo).
- HS-01 becomes "the contracts surface is published in `@agentic-sdlc-kit/contracts`" via the
  existing release channel (npm-release-kit). No new package identity.
- ENF-02 (single schema source), ENF-03 (single fingerprint impl), ENF-04 (single enums) now
  target the kit's contracts package as the sole definition site.
- XT-C1 (contracts task) executes inside `agentic-sdlc-kit` and becomes the W1 entry row;
  `XT-W1` (nemesis-workspace scaffold) remains optional developer tooling, not a W0 prerequisite.
- Every other wave/handshake reference to `nemesis-contracts` reads as
  `@agentic-sdlc-kit/contracts` from the effective handshakes onward.

## 14. Amendment A-002 (2026-12-12) — ecosystem linking slice: naming, trust boundary, and the deferred backlog

Decision:

1. Slash commands are hyphenated: `/kit-feature`, `/kit-fix`, `/kit-resume`. The colon form (`/kit:feature`) is withdrawn (ADR-0013, amended 2026-12-12). No host adapter ever installed it.
2. Only a human may waive a review finding or record a `source: user` clarification answer. A declared agent may request a waiver or record an assumption; it may not authorize either. This is enforced in core (`review-workflow.ts`, `waiver.requires-human`) and in the CLI (`elicit.ts`, `clarification.requires-human`).
3. A feature with unresolved blocking clarification questions stops at `human.clarification`. The value is an additive member of `NextRequiredActionSchema`; the schema version stays 1. The contract states that a host which does not know a `requiredAction` must stop there rather than proceed.
4. Installed packs are digest-pinned in `.ai-kit/packs.lock.json`. The pin proves integrity against the lock. It does not prove who wrote the lock; that is control-plane isolation, deferred (B-01).
5. Every programme item not built in this slice is recorded in `docs/roadmap/ECOSYSTEM-BACKLOG.md` with an ID, an owner repo, a status and a precondition. Pasted claims are recorded there as verified, stale or unverified, with the file and line that decided each.

Mapped consequences (normative):

- DEP-01 is unchanged. The kit's packages import only `@agentic-sdlc-kit/contracts` and their own siblings within the rules of the architecture guard.
- Cursor ships rules-only for `/kit-*` commands. Its command directory and rule frontmatter are UNVERIFIED (ECOSYSTEM-BACKLOG §4). No host is claimed to intercept edits except where its adapter says so.
- The review fingerprint binds verdicts to working-tree content. `verify` still requires HEAD to equal the pinned revision. Both rules stand; neither replaces the other.
- The sdlc-guard hook does not yet classify `kit review --waive` as human-only (B-07). Until it does, the core refusal is the only enforcement for that path.
