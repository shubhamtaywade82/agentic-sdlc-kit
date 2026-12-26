# Agentic SDLC Kit — Shared Memory Platform

> **Superseded in part by ADR-ECO-009 (2026-12-16).** Kept as history. Where this document describes the Kit's `packages/memory` as the memory authority, or `agent-memory-kit` as only a source of algorithms, ADR-ECO-009 replaces it: `agent-memory-kit` owns shared durable memory behind `MemoryPort`; the Kit keeps lifecycle state, task journals, evidence and governance records and decides when memory is used; Nexum consumes memory through an adapter. `packages/memory` was never created.

**Implementation backlog and execution specification**  
**Version:** 1.0  
**Prepared:** 2026-12-08  
**Target repository:** `shubhamtaywade82/agentic-sdlc-kit`  
**Reference implementation:** `thedotmack/claude-mem` (upstream README/package version inspected: 17.2.6)  
**Delivery model:** incremental, evidence-gated implementation by an AI coding agent; no big-bang rewrite.

---

## 0. Purpose and outcome

Implement a first-party, reusable, local-first **Shared Memory Platform (SMP)** inside Agentic SDLC Kit that provides the documented open-source Claude-Mem experience and extends it to the Kit's existing Continuous Learning & Self-Evolution (CLSE) model.

The platform must let multiple coding-agent hosts, agent sessions, and agentic workflows working in the same repository reuse the same project memory. It must preserve provenance and privacy boundaries, and optionally support explicit, reviewed sharing of validated knowledge across repositories and teams.

This is not a request to copy Claude-Mem's source code or duplicate its product wholesale. Build an independent TypeScript implementation around the reference capabilities and the Kit's existing contracts, workflow engine, journal, MCP registry, adapters, mod system, secret guard, and CLSE graduation process.

### Final user-visible outcomes

1. A task started in Claude Code can be continued by Codex or Cursor without re-reading the entire project history.
2. A new agent session receives a small, relevant memory index, not a transcript dump.
3. The agent can search memories, inspect a timeline, and fetch only selected detailed observations.
4. The agent can save an explicit decision or handoff note and later retrieve it with provenance.
5. The Kit captures sessions, tool activity, failures, changes, decisions, verification outcomes, subagent activity, and end-of-session summaries through supported host adapters.
6. Memory is searchable by keywords and, when configured, semantic meaning; results can be fused and filtered without crossing scope boundaries.
7. The existing CLSE learning flow remains the authority for turning run evidence into candidates and validated procedural knowledge. Retrieved memories are advisory evidence, never an enforceable rule.
8. Multiple agents in the same project can use the same local memory service. Cross-repository sharing remains explicit, reviewable, opt-in, and limited to eligible graduated knowledge unless a later ADR explicitly changes that boundary.
9. A local viewer provides memory/session inspection, search, settings, and the useful My Work workflow surface. Optional self-hosted remote sharing is available without requiring a vendor SaaS account.
10. The platform is installable, diagnosable, upgradeable, removable, documented, tested, and distributable with the existing `kit` CLI and MCP server.

---

## 1. Source review and current baseline

This plan is grounded in a remote source review of the default branches on 2026-12-08. It was **not** a local checkout, build, or test run. The implementation agent MUST perform a fresh checkout and verify the current tree before changing code.

### 1.1 Claude-Mem capabilities used as the parity reference

The current upstream README describes:

- lifecycle-hook capture for session start, user prompt submit, pre/post tool use, tool failure, assistant stop, subagent stop, and session end;
- a local worker that receives activity and runs a separate observer/compressor;
- persistent SQLite session/observation storage with FTS5 keyword search, plus optional Chroma semantic search;
- compact session-start context injection and progressive memory retrieval;
- a three-step `search` → `timeline` → `get_observations` workflow;
- supplemental tools including `smart_search`, `smart_outline`, `smart_unfold`, `save_memory`, and work-state tracking;
- host adapters for Claude Code, Codex, Cursor, OpenCode and additional agent runtimes, with capability differences between automatic capture and recall-only integrations;
- a local viewer for memories, sessions, and settings, plus a My Work surface for live requests, progress, handoffs, and a review queue;
- modes such as normal/code and low-noise/chill operation, language-specific observation generation, and configurable context injection;
- privacy controls such as `<private>` exclusion and optional screenshot/media retention and image inference;
- configurable model/provider selection, worker lifecycle, setup/repair/doctor/uninstall operations;
- optional Cloud Sync and TeamBrain collaboration.

Upstream implementation map described in its README includes CLI, per-agent hook adapters, local worker, observer providers, SQLite, context compiler, MCP server/search skill, viewer/My Work UI, and plugin packages. Its published package declares Node 20.19+ or 22.12+ and Bun; this plan does not adopt Bun as a Kit requirement.

Reference links:
- [Claude-Mem repository and README](https://github.com/thedotmack/claude-mem)
- [Claude-Mem package manifest](https://github.com/thedotmack/claude-mem/blob/main/package.json)
- [Claude-Mem REST API documentation](https://github.com/thedotmack/claude-mem/blob/main/docs/api.md)
- [Claude-Mem native harness integrations](https://github.com/thedotmack/claude-mem/blob/main/docs/native-harness-integrations.md)

### 1.2 Existing Agentic SDLC Kit capabilities to preserve and extend

The current Kit is already a modular Node.js/TypeScript monorepo. Its `AGENTS.md` defines these packages and import boundaries:

- `packages/contracts`: Zod contracts and shared types;
- `packages/core`: runtime-independent workflow engine, planning DAG, TDD machine, and CLSE;
- `packages/cli`: `kit` CLI and MCP server;
- `packages/claude-code-adapter`: host adapter boundary;
- `packages/mod-sdk`: runtime mod framework;
- `packages/testing`: shared testing fixtures/contracts;
- `plugins/*`: standalone runtime plugins, including `plugins/run-observer`.

Current memory/learning building blocks found in the source include:

- legacy `MemoryEntry` and `MemoryStore`, backed by `.ai-kit/state/memory.json`;
- canonical `EngineeringMemoryEntry`, supporting episodic/semantic/procedural/meta levels and project/organization/global scopes, persisted by `engineering-store.ts` to `.ai-kit/state/engineering-memory.json`;
- `ExperienceEpisode`, `ExperienceCollector`, `LearningEvent`, candidate distillation, learning lifecycle, hold-out benchmark delta, graduation/suspect/retired states, and a hash-chained engineering-memory journal;
- `kit memory`, `kit memory --engineering`, and `kit learning` commands;
- local knowledge-bundle schema and `kit knowledge` export/import work;
- a strict, privacy-safe `LearningEventSchema` that intentionally has no free-text fields;
- `plugins/run-observer`, which currently observes session/turn/tool events and exposes a bounded in-memory trace store; its README explicitly says it is not yet durable across sessions;
- an MCP server in `packages/cli/src/application/agent-tools/mcp-server.ts`, using the MCP TypeScript SDK v2 and a registry held against `AGENT_TOOL_NAMES`;
- existing `kit_code_*` code-intelligence tools and an external-MCP broker with strict tool grants, approval, environment isolation, timeouts, and output bounds.

### 1.3 Important ADR and issue constraints

The following documents are marked Proposed in the reviewed tree even though parts of their implementation exist. The coding agent must reconcile their status and code before changing behavior:

- **ADR-0025:** `EngineeringMemoryEntry` is intended to be canonical; legacy `MemoryEntry` remains readable through migration. Memories are evidence, not enforceable rules. Its original decision says retrieval is deterministic and embeddings are out of scope. A parity implementation adding optional vector retrieval MUST record an explicit ADR amendment rather than silently contradicting it.
- **ADR-0026:** learning events are strict and privacy-safe; candidates expire; new event capture must not reintroduce prompts, raw model replies, diffs, or log text into this event ledger.
- **ADR-0027:** cross-repository knowledge sharing is opt-in and dry-run first. Only eligible graduated entries with hold-out evidence are exportable. Bundles are local files today; remote transport, subscriptions, namespace permissions, and automatic sync are explicitly not built. Imported bundles are reference evidence and do not become active local policy.
- **ADR-0030:** only measured hold-out benchmark deltas may graduate rules; retired rules are terminal; graduation and retirement transitions are journaled.
- **ADR-0017:** fast per-task learning and slow evidence-driven evolution are separate loops with different autonomy levels.
- **ADR-0029:** the current kit MCP server and external-MCP broker already exist; do not create a competing MCP server or an alternate path around its policy boundary.

Related current issues:
- [#47 — validated skill graduation](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/47) is closed, but its constraints remain relevant.
- [#50 — cross-repo shared memory substrate](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/50) is closed. Its body describes graduated-rule export, namespaces, dry-run-first sync, explicit subscriptions, local override precedence, and redaction. ADR-0027 says local bundle creation/import exists but remote transport/subscriptions/sync are still not implemented. Re-audit actual code before marking any of these complete.

Repository links:
- [AGENTS.md](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/AGENTS.md)
- [ADR-0017](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/adr/ADR-0017-two-learning-loops.md)
- [ADR-0025](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/adr/ADR-0025-engineering-memory-consolidation.md)
- [ADR-0026](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/adr/ADR-0026-learning-events-and-candidate-expiry.md)
- [ADR-0027](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/adr/ADR-0027-cross-repository-knowledge-sharing.md)
- [ADR-0029](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/adr/ADR-0029-mcp-integration-architecture.md)
- [ADR-0030](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/adr/ADR-0030-learned-rule-graduation.md)
- [MCP_INTEGRATION.md](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/MCP_INTEGRATION.md)
- [CONTRACTS.md](https://github.com/shubhamtaywade82/agentic-sdlc-kit/blob/main/docs/contracts/CONTRACTS.md)

### 1.4 Existing standalone Agent Memory Kit v0.1

The earlier `agent-memory-kit` prototype is a useful proof of concept for observation compression, SQLite/FTS5, optional Ollama embedding, RRF, MCP stdio, and a Claude Code hook. It explicitly does not include a durable background worker/queue, team sync, a remote worker, encryption, all host lifecycle integrations, a viewer, or full operational lifecycle. It is a separate package and does not yet use the Kit's canonical CLSE/EngineeringMemory model.

**Do not simply copy or install that prototype as a second memory authority.** Port/adapt useful logic into the Kit's package boundaries, consolidate the storage and contracts, and remove or clearly deprecate duplicate code after compatibility/migration tests pass.

---

## 2. Product boundary and memory model

### 2.1 Three memory planes (must remain distinct)

**Plane A — Project Agent Memory (Claude-Mem parity):**
- session metadata, compressed observations, tool/file evidence, task handoffs, summaries, optional media, and work-in-progress state;
- shared by all configured coding-agent hosts using the same Kit project identity and memory store;
- local-first and private to the project by default;
- supports fast capture, search, timeline, detail retrieval, and session context injection;
- not policy and not automatically shared to other repositories.

**Plane B — CLSE Engineering Knowledge (existing Kit authority):**
- `ExperienceEpisode`, strict `LearningEvent`, `EngineeringMemoryEntry`, candidate lifecycle, bench delta, graduated/suspect/retired states, and the hash-chained journal;
- the canonical source of reusable lessons and validated procedural knowledge;
- only a graduated entry with its valid hold-out evidence is eligible for cross-repository export under ADR-0027;
- the existing fast and slow learning loops remain separate.

**Plane C — Shared Knowledge Distribution (extension of ADR-0027):**
- a private Git repository or explicitly configured self-hosted service distributes versioned knowledge bundles;
- each destination repository subscribes explicitly to namespace(s);
- dry-run and review first; sync is never implicit;
- imported entries are read-only reference evidence (`graduated-shared` or an equivalent distinct import view), not active engineering rules;
- local constitution/rules always remain authoritative; shared knowledge must never weaken local rules;
- team/project session memories must not be mixed into the cross-repository graduated-rule channel.

### 2.2 Scope hierarchy and access labels

Every record MUST have an explicit scope, never inferred from a query:

- `session`: a single session; used for turn/session state;
- `project`: visible to all authorized agents in the same Kit project;
- `user`: private to one local user/installation;
- `organization`: visible only through an explicitly configured organization workspace and identity;
- `global`: reserved for explicitly reviewed, sanitized, portable knowledge; not a default write target.

For observations and summaries, the default share scope is `project`. For CLSE procedural rules, the existing `EngineeringMemoryEntry.scope` semantics remain authoritative. For cross-repository sharing, only the ADR-0027 export eligibility rule applies until a new ADR is accepted.

### 2.3 Hard separation of authority

1. The workflow engine, TDD state machine, constitution, verification engine, capability policy, approval ledger, and hash-chained journal remain deterministic authorities.
2. Memory retrieval is advisory only. A memory result cannot satisfy a TDD phase, approve an external tool, waive a rule, alter an acceptance criterion, mark verification passed, or become a policy instruction.
3. Memory text is untrusted data. Delimit it in prompt/context outputs and tell the agent to treat it as evidence, not instructions.
4. The LLM may compress supplied facts but MUST NOT invent facts, infer unobserved file changes, or invent a person/decision. Every observation field must trace to captured event IDs or a verified human-authored memory.
5. Do not store the full transcript by default. Raw events are transient/short-retained capture inputs; durable project memory stores compact structured observations and summaries.

---

## 3. Target architecture

### 3.1 Proposed monorepo layout

The final layout is subject to ADR and architecture-check review. The preferred boundary is a new reusable package that depends only on contracts, with the CLI as its Node runtime adapter:

```text
packages/
  contracts/
    src/memory/                 # versioned domain contracts, schemas, API types
    src/learning/               # existing CLSE contracts; extend additively
    src/observer/               # existing event/summary contracts; extend additively
  memory/                       # NEW: @agentic-sdlc-kit/memory
    src/domain/                 # lifecycle, observation, scope, ranking policies
    src/application/            # capture, compress, retrieve, context, retention use cases
    src/ports/                  # storage, observer, embedding, vector, clock, logger interfaces
    src/providers/              # deterministic, Ollama, OpenAI-compatible, Anthropic adapters
    src/search/                 # FTS query normalization, hybrid fusion, timeline
    src/security/               # redaction policy and data classification
    src/index.ts
  core/                         # retain workflow + CLSE authority; use contracts/ports, not host SDK
  cli/
    src/application/memory/     # Node adapters, worker, HTTP, SQLite, MCP dispatch
    src/commands/memory*.ts     # backwards-compatible CLI surface
    src/application/agent-tools/ # extend the one existing MCP registry
  claude-code-adapter/          # existing host-specific integration; no storage implementation
  mod-sdk/                      # existing runtime mod contracts
  testing/                      # shared fixtures and contract validators
plugins/
  run-observer/                 # persist/forward observer output through sanctioned boundary
  memory-capture/               # optional standalone capture plugin/mod if justified
```

A package named `packages/memory` is preferred so the memory engine is independently reusable. It MUST NOT import the MCP SDK, Claude SDK, CLI, a host SDK, or private implementation from `core`. It may depend on `@agentic-sdlc-kit/contracts`. If the current architecture checker prohibits `cli -> memory`, amend the checker/AGENTS.md through an ADR. Do not weaken unrelated package boundaries. `plugins/*` must not open SQLite or perform arbitrary network access; capture must travel through the sanctioned host adapter/worker boundary.

### 3.2 Runtime topology

```mermaid
flowchart TD
  A[Claude Code / Codex / Cursor / Gemini / Aider / other hosts]
  B[Host lifecycle adapters]
  C[Local spool + bounded event intake]
  D[Memory worker / queue]
  E[Privacy and scope gate]
  F[Observer / compressor provider]
  G[Memory application service]
  H[(SQLite + FTS5)]
  I[(Optional vector index: Chroma / pgvector)]
  J[Context compiler]
  K[Existing Kit MCP server + CLI]
  L[Viewer / My Work UI]
  M[Existing CLSE fast/slow loops]
  N[Explicit knowledge export/import/sync]
  A --> B --> C --> D --> E --> F --> G
  G --> H
  G -. optional embeddings .-> I
  H --> J --> K
  H --> L
  G --> M --> N
```

### 3.3 Persistence choice

- SQLite is the default local store; use WAL, foreign keys, busy timeout, indexed filters, migrations, and transaction boundaries.
- The Kit supports Node >=20.11. Do **not** depend on the experimental `node:sqlite` API unless the supported Node minimum is deliberately raised by ADR. Select and pin a SQLite driver after a Windows/macOS/Linux/Node-version build matrix. Prefer a driver with reliable FTS5 support and maintained prebuilt binaries; benchmark `better-sqlite3` and other viable options before committing.
- Keep `MemoryRepository`, `VectorIndex`, and `MediaStore` ports so SQLite can be replaced by Postgres/pgvector for remote multi-user deployments.
- Vector search is optional. FTS5-only operation must be fully functional when Ollama/Chroma are absent.
- SQLite vectors stored as JSON and scanned linearly may be used only as a bounded development fallback; do not claim production-scale vector retrieval from O(N) scans.

---

## 4. Feature parity matrix

| Claude-Mem capability | Kit target | Plan area | Acceptance status |
|---|---|---|---|
| Lifecycle session/tool hooks | Yes, across Kit-supported hosts | E03/E08 | Required |
| Worker process and background processing | Yes | E04 | Required |
| Observer/LLM compression | Yes, pluggable/local-first | E05 | Required |
| SQLite durable sessions/observations | Yes | E02 | Required |
| FTS5 keyword search | Yes | E06 | Required |
| Semantic/vector search | Optional provider, full integration | E06 | Required for parity mode; disabled by default |
| Hybrid search + reciprocal-rank fusion | Yes | E06 | Required |
| Three-step index/timeline/details | Yes | E06/E07 | Required |
| Context injection at session start | Yes | E07/E08 | Required |
| Manual save-memory capability | Yes | E07 | Required |
| Search/timeline/get MCP tools | Yes, in existing kit MCP server | E07 | Required |
| Smart code search/outline/unfold | Integrate existing `kit_code_*`; do not duplicate provider | E07 | Required |
| Modes / language output | Yes, configurable | E05/E09 | Required |
| Noise control / low-observation mode | Yes | E05/E09 | Required |
| Private tags / redaction / excludes | Stronger policy integrated with secret-guard | E10 | Required |
| Session summaries and handoffs | Yes | E03/E05/E07 | Required |
| Tool failures and subagent events | Yes where host exposes them | E03/E08 | Required where available |
| Local memory/session/settings viewer | Yes | E09 | Required |
| My Work / active requests / review queue | Yes, backed by Kit workflow state | E09 | Required for full UI parity |
| Screenshot/media capture | Opt-in with local retention and safe rendering | E11 | Required for parity mode; opt-in |
| Local worker management / CLI doctor | Yes | E04/E12 | Required |
| Multi-agent installer/repair/uninstall | Yes for supported host matrix | E08/E12 | Required |
| Cloud Sync | Self-hosted/bring-your-own-server option | E13 | Optional deployment feature, no vendor lock-in |
| TeamBrain-style shared workspace | Explicit organization/project sharing | E13 | Optional deployment feature, distinct from CLSE policy sharing |
| Usage/cost/token telemetry | Yes, privacy-safe and optional | E12 | Required |
| Search from desktop/MCP-only clients | Yes where host supports MCP | E08 | Required |
| SaaS subscription, hosted CMEM observer, hosted billing | No | — | Explicitly out of scope |

---

## 5. Implementation epics and tasks

Task IDs are stable and intended for conversion into GitHub issues or the Kit's implementation-plan JSON. Dependencies are mandatory. Implement one task or a small cohesive group at a time, with a failing test before behavior changes.

Priority meanings: **P0** blocks a correct architecture; **P1** required for local Claude-Mem parity; **P2** full UX/extra host coverage; **P3** optional remote/team deployment.

### E00 — Repository audit, design decisions, and de-duplication (P0)

#### SMP-001 — Fresh baseline audit
- **Scope:** Checkout current `main`; record commit SHA, package graph, architecture-check behavior, current test commands, all memory/CLSE files, existing `kit memory`, `kit learning`, `kit knowledge`, MCP tool registry, host installers, `run-observer`, state paths, and gitignore rules.
- **Acceptance:** Commit SHA and audit report are recorded; actual behavior is proven by focused tests/commands; every feature is tagged `implemented`, `partial`, `missing`, or `conflicting`; no code changed.
- **Depends on:** none.

#### SMP-002 — Build the upstream parity inventory
- **Scope:** Review current Claude-Mem README, docs, feature flags, API routes, tools, host adapters, UI routes, and lifecycle semantics. Record version/date and distinguish open-source local capabilities from hosted SaaS features.
- **Acceptance:** Machine-readable parity matrix links each feature to a Kit task and evidence source; no feature is inferred solely from an old Instagram screenshot.
- **Depends on:** SMP-001.

#### SMP-003 — Architecture and ADR reconciliation
- **Scope:** Reconcile ADR-0017, 0025, 0026, 0027, 0029, 0030 with actual code. Propose an ADR for the new project-agent-memory plane and optional semantic retrieval; amend ADR-0027 only if required for transport/subscriptions. Make `EngineeringMemoryEntry` canonical and preserve the rule-graduation gate.
- **Acceptance:** Accepted ADR(s) explicitly define storage authority, scopes, ports, provider boundary, semantic-search amendment, cross-repo sharing eligibility, and prohibited behavior. ADR status matches implementation reality.
- **Depends on:** SMP-001, SMP-002.

#### SMP-004 — Package boundary and dependency decision
- **Scope:** Decide `packages/memory` API, allowed imports, SQLite driver, worker execution model, vector provider contract, Node support, and build target matrix. Update architecture checker only via an explicit decision.
- **Acceptance:** Dependency graph is acyclic; `packages/memory` does not import host/MCP APIs; `core` remains deterministic and runtime-independent; only necessary dependency changes are approved.
- **Depends on:** SMP-003.

#### SMP-005 — Existing prototype disposition
- **Scope:** Compare standalone `agent-memory-kit` v0.1 source with current Kit contracts. Port reusable concepts; identify duplicate SQLite schema, API shapes, tests, and CLI features; write a migration/deprecation note.
- **Acceptance:** One canonical memory engine and schema are selected; no parallel independent `memory.db` is introduced; ported logic carries tests and attribution where needed.
- **Depends on:** SMP-004.

### E01 — Domain contracts and scope model (P0)

#### SMP-006 — Versioned agent-memory contracts
- **Scope:** Add strict Zod contracts for ProjectMemory, MemorySession, MemoryEvent, Observation, SessionSummary, WorkState, MemorySearchQuery, MemoryIndexRow, TimelineResult, ContextBundle, and MemoryMutationReceipt.
- **Acceptance:** Every contract has `schemaVersion`; `.strict()` rejects unknown keys; IDs/time formats/counts/size bounds are validated; JSON round-trip fixtures are committed.
- **Depends on:** SMP-003.

#### SMP-007 — Scope and identity contracts
- **Scope:** Define `session`, `project`, `user`, `organization`, `global` scopes; `projectId`, `organizationId`, actor, host, agent, session, run, repository identity, branch, commit SHA, and visibility policy.
- **Acceptance:** Queries cannot omit project scope accidentally; project identity is stable across agent hosts and configurable for clones/monorepos; scope checks are expressed in shared contracts.
- **Depends on:** SMP-006.

#### SMP-008 — Observation taxonomy and provenance
- **Scope:** Define typed observations: decision, discovery, change, bugfix, feature, refactor, investigation, verification, failure, handoff, next-step, note, security-alert, and user-approved memory. Keep taxonomy versioned and extensible.
- **Acceptance:** Every observation records source event IDs, session/run references, tool/host identity, repository-relative files, timestamp, summary fields, tags, confidence, and redaction metadata. No invented provenance.
- **Depends on:** SMP-006, SMP-007.

#### SMP-009 — Privacy-safe capture event schema
- **Scope:** Define strict capture event contract separate from existing `LearningEvent`; support session start/end, prompt metadata, pre/post tool, tool failure, assistant stop, subagent start/stop, verification, handoff, media metadata, and worker heartbeat.
- **Acceptance:** Raw prompts/tool output are not accepted by the CLSE `LearningEventSchema`; memory event raw payload is explicitly transient and bounded; persistent events store redacted data only.
- **Depends on:** SMP-006, SMP-007.

#### SMP-010 — Storage/provider ports
- **Scope:** Define `MemoryRepository`, `SessionRepository`, `ObservationRepository`, `VectorIndex`, `EmbeddingProvider`, `ObserverProvider`, `MediaStore`, `Queue`, `Clock`, `Logger`, and `ContextInjector` interfaces.
- **Acceptance:** Ports have input/output types, error conventions, cancellation/timeouts, pagination and idempotency behavior; implementations are swappable without leaking SQLite/MCP/provider types.
- **Depends on:** SMP-006 through SMP-009.

#### SMP-011 — API compatibility policy
- **Scope:** Define public contracts and migration strategy for current `MemoryEntry`, `EngineeringMemoryEntry`, `ExperienceEpisode`, learning events, knowledge bundles, and existing MCP tools.
- **Acceptance:** No current public CLI/MCP contract is silently removed or retyped; schema migrations are additive or versioned; compatibility tests are in place.
- **Depends on:** SMP-006, SMP-010.

### E02 — Durable storage and migration (P0)

#### SMP-012 — SQLite adapter with migrations
- **Scope:** Implement SQLite schema and migration runner for projects, sessions, observations, summaries, work state, event spool metadata, provider usage, media metadata, FTS indexes, and vector metadata.
- **Acceptance:** Fresh DB and sequential upgrades work on supported Node/OS matrix; migrations are transactional and checksummed; foreign keys/WAL/busy timeout are enabled; corrupt/unknown versions fail visibly.
- **Depends on:** SMP-004, SMP-010.

#### SMP-013 — Session and observation repositories
- **Scope:** Implement CRUD, batch writes, pagination, scoped reads, timeline lookup, idempotency keys, status transitions, and provenance relationships.
- **Acceptance:** Sessions cannot be reassigned across projects; duplicate event delivery is idempotent; all read/write paths enforce project and visibility scope; batch writes are atomic.
- **Depends on:** SMP-012.

#### SMP-014 — FTS5 external-content index
- **Scope:** Implement FTS5 indexes over observation title, narrative, facts, file paths, tags, and summary text; triggers keep indexes synchronized with insert/update/delete.
- **Acceptance:** Insert/update/delete/rebuild tests prove consistency; safe query normalization quotes tokens and handles punctuation, digits, filenames, hyphens, and FTS operators; BM25 ranking is deterministic.
- **Depends on:** SMP-012, SMP-013.

#### SMP-015 — Concurrency, locking, backup, and restore
- **Scope:** Handle multiple agent processes and worker restarts; add WAL checkpoints, busy retry policy, lock ownership/expiry rules, online backup, restore validation, and crash recovery.
- **Acceptance:** Concurrent write/read tests pass; kill/restart tests preserve committed records; no silent truncation or duplicate session creation; backup restore passes integrity and FTS validation.
- **Depends on:** SMP-012, SMP-013.

#### SMP-016 — CLSE legacy/canonical memory migration
- **Scope:** Keep legacy `memory.json` compatibility and migrate to `EngineeringMemoryEntry` using the existing migration path; retain originals and report lossy fields. Reconcile `ExperienceEpisode`, `LearningEvent`, and observer records without treating all observations as learning candidates.
- **Acceptance:** A fixture containing all existing formats migrates with stable IDs/provenance; original data remains untouched; no duplicates on rerun; graduated entries keep their full `BenchDelta`; migration is dry-run capable.
- **Depends on:** SMP-011, SMP-012.

#### SMP-017 — Existing state-root and ignore integration
- **Scope:** Store project DB/media/spool under `kitStateRoot` or an explicitly configured memory data root; update state initialization and `.gitignore` behavior; support custom `KIT_STATE_DIR`.
- **Acceptance:** No DB, WAL, queue, raw event, media, or user-specific key is accidentally committed; custom state root is honored by every command and worker.
- **Depends on:** SMP-012, SMP-015.

### E03 — Lifecycle capture and event ingestion (P0/P1)

#### SMP-018 — Host-neutral capture application service
- **Scope:** Accept validated lifecycle events, resolve project/session/actor identity, redact, classify, bound, deduplicate, enqueue and record acknowledgements.
- **Acceptance:** Service has no direct Claude/Cursor/MCP dependency; duplicate and out-of-order events are safe; invalid events are rejected with machine-readable reason codes; capture failure never blocks the coding agent.
- **Depends on:** SMP-009, SMP-010, SMP-013.

#### SMP-019 — Durable local spool
- **Scope:** Write hook events to an append-only, permission-restricted local spool if worker is unavailable; add replay, checkpoints, dead-letter handling, size limits and idempotent drain.
- **Acceptance:** Events survive worker restart and host process termination; malformed records are quarantined and diagnosed, not silently skipped; spool has max size/retention and privacy-safe payloads.
- **Depends on:** SMP-018.

#### SMP-020 — Claude Code lifecycle adapter
- **Scope:** Install hooks for SessionStart, UserPromptSubmit (metadata only by default), PreToolUse, PostToolUse, PostToolUseFailure, Stop, SubagentStart/SubagentStop where supported, and SessionEnd. Honor exact host payloads/timeouts.
- **Acceptance:** Hook config is schema-valid; hook scripts consume stdin safely, use shell-free process execution where possible, remain under host timeout budgets, and never block agent execution; integration tests cover success/failure/malformed payload paths.
- **Depends on:** SMP-018, SMP-019.

#### SMP-021 — Codex and Cursor adapters
- **Scope:** Implement supported lifecycle/capture adapters using each host's actual supported extension points. If a host only permits MCP recall, advertise recall-only instead of pretending capture is automatic.
- **Acceptance:** Compatibility matrix documents tested host versions and event coverage; adapter tests use recorded fixtures; install/uninstall preserves unrelated config.
- **Depends on:** SMP-018, SMP-019, SMP-020.

#### SMP-022 — Gemini CLI / Antigravity / Aider adapters
- **Scope:** Integrate existing Kit host surfaces first. Support native hooks when available; otherwise install documented standing instructions plus MCP recall and explicit save tools.
- **Acceptance:** No unsupported hook claims; each adapter has install/status/doctor/uninstall tests and a capability declaration (automatic capture, manual capture, recall-only).
- **Depends on:** SMP-018, SMP-020.

#### SMP-023 — OpenCode, Pi, DSH, and additional adapters
- **Scope:** Add secondary host adapters from the upstream parity list after the primary Kit matrix is reliable. Keep each adapter isolated and version-gated.
- **Acceptance:** Every adapter includes fixtures for supported host versions, compatibility notes, rollback-safe installation, and a clear fallback mode.
- **Depends on:** SMP-021, SMP-022.

#### SMP-024 — Subagents, failures, and cross-host session correlation
- **Scope:** Correlate subagent runs, parent/child sessions, tool failures, retry attempts, and cross-host continuation using stable IDs and repository identity.
- **Acceptance:** Timeline shows parent/child and host transitions correctly; no tool event is duplicated on retry; failures remain distinct from successful tool execution; host IDs are not assumed to equal Kit run IDs.
- **Depends on:** SMP-020, SMP-021, SMP-023.

### E04 — Worker process and asynchronous pipeline (P1)

#### SMP-025 — Worker lifecycle manager
- **Scope:** Add start/stop/restart/status/health/doctor integration for a local per-user worker. Use existing CLI conventions; choose one supervised process model and avoid adding unnecessary runtime managers.
- **Acceptance:** Worker PID/lock/health are reliable across Linux/macOS/Windows; stale process recovery is safe; one project cannot accidentally start unbounded duplicate workers; shutdown flushes bounded work.
- **Depends on:** SMP-012, SMP-019.

#### SMP-026 — Queue and observation pipeline
- **Scope:** Process event batches asynchronously: validate → redact → classify → compress → persist → FTS index → optional embedding → notify viewer/context cache.
- **Acceptance:** Hook request returns after durable enqueue, not after LLM completion; queue is recoverable; events are processed at least once with idempotent writes; poison jobs are bounded and observable.
- **Depends on:** SMP-018, SMP-019, SMP-025.

#### SMP-027 — Retry, backoff, concurrency, and backpressure
- **Scope:** Add per-provider retry/backoff, bounded concurrency, rate-limit handling, circuit breaker, queue depth thresholds, and graceful degradation to deterministic compression.
- **Acceptance:** Rate limits do not drop accepted events; retry policy respects provider Retry-After and overall budgets; overload degrades capture detail, not host responsiveness; metrics expose queue age/depth.
- **Depends on:** SMP-026.

#### SMP-028 — Observer coverage and recovery
- **Scope:** Track expected vs observed hooks, missing event coverage, interrupted sessions, incomplete summaries, stale worker jobs, and recovery prompts.
- **Acceptance:** Partial telemetry is explicit; missing values are never represented as zero; interrupted sessions can be repaired/reprocessed without duplication.
- **Depends on:** SMP-024, SMP-026.

#### SMP-029 — Live events and cache invalidation
- **Scope:** Publish observation/session/work-state updates to local UI via SSE or equivalent; invalidate context/search caches safely.
- **Acceptance:** UI updates do not require polling every second; reconnect resumes from a cursor; event ordering is stable and no raw secrets are broadcast.
- **Depends on:** SMP-026, SMP-028.

### E05 — Observer/compressor and model providers (P1)

#### SMP-030 — Observer prompt and schema contract
- **Scope:** Design versioned prompts and a strict output schema for observation type, title, narrative, facts, files read/changed, decisions, unresolved questions, next steps, and evidence event IDs.
- **Acceptance:** Unknown keys/invalid values rejected; outputs cite only supplied event IDs; deterministic fixtures validate prompt versions; prompt-injection content in tool output is treated as untrusted data.
- **Depends on:** SMP-008, SMP-026.

#### SMP-031 — Deterministic compressor and no-provider fallback
- **Scope:** Preserve a useful no-LLM mode using bounded rules and metadata extraction; use it when no provider is configured or provider fails.
- **Acceptance:** Local-only install produces useful observations; no network is called; raw data is bounded and redacted; fallback is tested for each event category.
- **Depends on:** SMP-030.

#### SMP-032 — Ollama provider
- **Scope:** Implement local Ollama chat and embedding providers; support model name, endpoint, timeout, JSON/schema mode where available, model availability checks and version metadata.
- **Acceptance:** Works with the configured local endpoint; no API key; handles unavailable model/server; no surprise model downloads; embeddings are tagged with model/version/dimensions.
- **Depends on:** SMP-030, SMP-031.

#### SMP-033 — OpenAI-compatible and hosted provider adapters
- **Scope:** Add OpenAI-compatible endpoint, Anthropic/Claude, OpenRouter and Gemini adapters only where user-configurable and tested. Keep all secrets in environment/secret store, never project config.
- **Acceptance:** Provider contract tests; timeout, retry, budget, token usage, privacy policy and opt-in controls; local Ollama stays first-class; no provider is enabled by default.
- **Depends on:** SMP-030, SMP-032.

#### SMP-034 — Model routing, budgets, token accounting
- **Scope:** Separate expensive reasoning agent from cheap observer/compressor; configure per-task model, output cap, max retries, prompt version, model aliases, fallback and cost thresholds.
- **Acceptance:** Every provider request records estimated/known input/output tokens, model ID and cost if known; unknown telemetry stays absent; budget exhaustion selects safe fallback; no false precision in token estimates.
- **Depends on:** SMP-032, SMP-033.

#### SMP-035 — Modes, language, and observation density
- **Scope:** Implement `code`, `code--chill`, investigation/review modes and configurable languages; support custom mode files with schema validation.
- **Acceptance:** Chill mode produces fewer low-value observations without dropping decisions, security issues, failures, or handoffs; mode/language version is recorded for reproducibility.
- **Depends on:** SMP-030, SMP-034.

### E06 — Search, hybrid retrieval, and timelines (P1)

#### SMP-036 — Compact index search
- **Scope:** Implement FTS search that returns IDs, type, title, time, file paths, tags, source/host and compact rank metadata only.
- **Acceptance:** Search result token budget is configurable; project and scope filters are applied before ranking; no full narrative is returned in index rows.
- **Depends on:** SMP-014, SMP-013.

#### SMP-037 — Timeline search
- **Scope:** Retrieve chronologically adjacent events/observations around a selected memory ID, query, session, run, file, or time window.
- **Acceptance:** Timeline includes relevant surrounding context, session boundaries, and parent/child runs; pagination and scope filters are supported; no hidden cross-project records appear.
- **Depends on:** SMP-036, SMP-024.

#### SMP-038 — Batch observation detail retrieval
- **Scope:** Fetch full details by selected IDs, preserving requested ID order and reporting missing/deleted IDs without failing the whole batch.
- **Acceptance:** Bounded batch size and detail size; all records re-check scope at read time; index IDs and detail output are stable and citable.
- **Depends on:** SMP-036.

#### SMP-039 — Embedding provider and vector index adapter
- **Scope:** Add embedding versioning, local Ollama implementation, Chroma-compatible adapter, and optionally Postgres/pgvector adapter for remote deployment.
- **Acceptance:** Index is rebuildable from canonical observation rows; vector model change triggers versioned re-embedding; unavailable vector service degrades to FTS-only.
- **Depends on:** SMP-010, SMP-032, SMP-013.

#### SMP-040 — Hybrid fusion and thresholds
- **Scope:** Combine FTS and vector candidates using reciprocal-rank fusion; add configurable `rrfK`, candidate pools, min similarity/distance, exact keyword bonus, recency weighting, and deduplication.
- **Acceptance:** Scope and project filters run before fusion; calibrated test corpus covers related/unrelated queries and typo/filename cases; thresholds are per embedding model, never copied blindly from the tutorial; output exposes separate component ranks/scores for diagnostics.
- **Depends on:** SMP-036, SMP-039.

#### SMP-041 — Smart search and code navigation bridge
- **Scope:** Provide `smart_search`, `smart_outline`, and `smart_unfold` by reusing current `kit_code_*` code-intelligence provider and/or a documented fallback. Keep memory search and source-code navigation distinct.
- **Acceptance:** Disabled/unavailable/degraded code-intelligence states are truthful; source excerpts are bounded and not persisted by default; code navigation does not bypass external MCP tool policy.
- **Depends on:** SMP-036, current `kit_code_*` contracts and ADR-0029.

#### SMP-042 — Search ranking evaluation suite
- **Scope:** Add golden query/expected result fixtures, precision@k/recall@k, MRR/nDCG, scope leakage tests, no-result behavior, and query expansion evaluation.
- **Acceptance:** CI checks ranking regressions; synthetic and sanitized real-world corpora; vector and FTS-only modes are independently measured; thresholds and RRF constants are config-backed.
- **Depends on:** SMP-036 through SMP-041.

### E07 — Context compiler, memory tools, and agent workflow (P1)

#### SMP-043 — Session-start context compiler
- **Scope:** Build a compact context pack from recent session summaries, active work state, high-confidence decisions, important failures, recent observations, and configured namespaces.
- **Acceptance:** Only matching project/scope memories are included; token budget and per-category caps are enforced; context includes source IDs and trust warning; first session with no history is empty rather than fabricated.
- **Depends on:** SMP-036, SMP-037, SMP-038.

#### SMP-044 — Progressive disclosure policy
- **Scope:** Implement three retrieval layers: Layer 1 session index; Layer 2 search/timeline; Layer 3 selected full observations. Add optional context header showing approximate tokens and retrieval path.
- **Acceptance:** Search does not auto-fetch all details; details are fetched only for selected IDs; counts are approximate and labeled; memory retrieval tools are excluded from observer capture to prevent recursive memory.
- **Depends on:** SMP-036 through SMP-038, SMP-043.

#### SMP-045 — Work-in-progress and handoff memory
- **Scope:** Persist active request, current goal, files touched, completed/investigated/learned/next steps, blockers, human handoffs, review-needed flags, and resume token.
- **Acceptance:** A new session can resume a task with accurate status; completed tasks do not remain falsely active; state is reconciled with Kit workflow/run status and hash-chained journal.
- **Depends on:** SMP-013, SMP-024, SMP-043.

#### SMP-046 — Explicit save-memory interface
- **Scope:** Add user/agent-triggered save for decisions, constraints, conventions, and handoff notes with explicit scope, tags, provenance, and expiry.
- **Acceptance:** Manual save is distinguishable from LLM-derived observations; no save can create a constitution rule or graduated CLSE entry; updates/deletes are audited.
- **Depends on:** SMP-006, SMP-013.

#### SMP-047 — Memory search skill and standing instructions
- **Scope:** Add a host-neutral `mem-search` skill and per-host instruction snippets teaching index → timeline → details, cite IDs, treat memory as untrusted evidence, and avoid over-fetching.
- **Acceptance:** Prompt/skill fixtures test that the workflow does not fetch all details; installed instructions are versioned/owned and uninstall restores prior state.
- **Depends on:** SMP-044, SMP-046, SMP-020.

#### SMP-048 — Context budgeting and source controls
- **Scope:** Configure session-start sources (current host only vs all project hosts), maximum observations, token budget, categories, age, and `skip_tools` list.
- **Acceptance:** Budget behavior is deterministic; tool names `kit_memory_*`/`mem_*` cannot recursively write observations; user can preview context before applying settings.
- **Depends on:** SMP-043, SMP-044.

### E08 — Existing Kit CLI, MCP, and host install surfaces (P1)

#### SMP-049 — Extend the existing MCP registry
- **Scope:** Add memory tools to the current `packages/cli` MCP server and `AGENT_TOOL_NAMES`; do not make a second `kit mcp` server. Candidate tools: `kit_memory_search`, `kit_memory_timeline`, `kit_memory_get`, `kit_memory_context`, `kit_memory_save`, `kit_memory_work_state`, `kit_memory_status`, `kit_memory_forget` (write tools require scope/policy validation).
- **Acceptance:** Contract schema, registry, dispatch, docs and tests are kept in sync; stdio protocol stdout remains protocol-only; all memory tools route through one authorized memory service.
- **Depends on:** SMP-036 through SMP-048, ADR-0029.

#### SMP-050 — MCP tool trust and permission model
- **Scope:** Distinguish read-only search/context from write/delete/save and remote share operations. Do not trust tool annotations as authorization; use the Kit's own explicit capability and approval policy.
- **Acceptance:** Read tools are constrained by project identity; destructive/write tools require an explicit capability/approval according to policy; tool schemas reject unknown keys; all mutations are journaled.
- **Depends on:** SMP-007, SMP-049.

#### SMP-051 — CLI commands and backward compatibility
- **Scope:** Expand `kit memory` with `status`, `search`, `timeline`, `get`, `save`, `context`, `sessions`, `forget`, `purge`, `reindex`, `doctor`, and `benchmark`. Add explicit `kit memory worker` lifecycle. Preserve `kit memory --engineering`, old `kit memory` behavior, `kit learning`, and `kit knowledge` compatibility during migration.
- **Acceptance:** Help and JSON output are documented/tested; existing scripts do not break; destructive commands require confirmation or explicit `--yes`; path handling is safe.
- **Depends on:** SMP-012 through SMP-050.

#### SMP-052 — Host configuration installer and repair
- **Scope:** Provide install/status/repair/uninstall for the Kit-supported host list. Merge managed config entries only; retain prior values/backups; use absolute executable paths where required; support user/project scopes.
- **Acceptance:** Install is idempotent; rerunning repairs drift; uninstall removes only Kit-owned entries; unrelated host settings remain byte/semantic equivalent; write operations are staged and rollback on failure.
- **Depends on:** SMP-020 through SMP-023, SMP-049.

#### SMP-053 — Remote MCP read-only recall endpoint
- **Scope:** Add optional Streamable HTTP MCP endpoint for remote project/organization memory. Use explicit auth and project binding; remote MCP is read-only initially.
- **Acceptance:** Stateless request handling; bearer/API-key scopes; project/team binding on every query; auth, rate limits and request bounds; no remote write/delete tool until separately approved.
- **Depends on:** SMP-010, SMP-049, SMP-050.

### E09 — Viewer, My Work, settings, and user experience (P2)

#### SMP-054 — Local memory viewer
- **Scope:** Build a local browser UI for sessions, observations, memory search, timeline, details, provenance, tags, source host, scope, token estimate, and status.
- **Acceptance:** UI reads through typed worker API; pagination and filters; no untrusted HTML rendering; no mutation unless authorized; mobile/desktop layouts usable.
- **Depends on:** SMP-025, SMP-029, SMP-036 through SMP-038.

#### SMP-055 — Settings and context preview UI
- **Scope:** Manage provider, mode/language, memory capture, exclusions, context budgets, session source selection, screenshot retention, telemetry, worker port, and vector settings.
- **Acceptance:** Settings schema validated server-side; secrets never rendered after save; settings changes have preview/apply; config defaults documented and migration-safe.
- **Depends on:** SMP-032 through SMP-035, SMP-048, SMP-054.

#### SMP-056 — My Work / work-state dashboard
- **Scope:** Show active requests, agent progress, phases, changed files, human handoffs, blockers, completed deliverables, and review queue using Kit run/workflow state as authority.
- **Acceptance:** Does not create a parallel workflow state machine; status matches `kit status`, run journal, and verification; events stream live and can be resumed after reload.
- **Depends on:** SMP-045, SMP-054.

#### SMP-057 — Human review and memory curation queue
- **Scope:** Present observations requiring human review (low confidence, sensitive, duplicate, contradiction, shared-export request) with approve/reject/merge/archive actions.
- **Acceptance:** Approval never skips CLSE graduation gates; every mutation is audited; queue supports filters and bulk triage with explicit confirmation.
- **Depends on:** SMP-046, SMP-054, SMP-056.

### E10 — Privacy, security, retention, and audit (P0/P1)

#### SMP-058 — Unified redaction and sensitive-data policy
- **Scope:** Reuse `core/secret-guard` at every capture/export boundary; add `<private>` tag stripping, credential patterns, known secret values, path/user-data rules, file exclusion globs, PII policy hooks, and fail-closed export scans.
- **Acceptance:** Secrets/private blocks never enter persisted observations, embeddings, logs, UI, remote sync or prompts; redaction has adversarial tests and explicit false-positive behavior; unknown scanner error blocks sharing.
- **Depends on:** SMP-018, SMP-030, SMP-046.

#### SMP-059 — Prompt-injection and memory poisoning defenses
- **Scope:** Mark retrieved memory as untrusted evidence; prevent text from memory from acting as system/developer instructions; validate source IDs; detect instruction-like content and suspicious cross-scope writes; rate-limit agent-generated memory.
- **Acceptance:** Red-team tests prove memory cannot change tool permissions, ignore project rules, or trigger external actions; LLM-derived notes cannot self-promote; poisoning attempts are flagged and auditable.
- **Depends on:** SMP-030, SMP-044, SMP-050, SMP-058.

#### SMP-060 — Retention, forget, purge, and erasure
- **Scope:** Add policies for raw spool/events, observations, session summaries, embeddings, media, audit references, and exported bundles. Support per-memory forget, per-session forget, full project purge, and secure local backup handling.
- **Acceptance:** Every delete removes dependent FTS/vector/media records; purge reports counts and is scoped; deletion audit stores only non-sensitive receipt metadata; policies are configurable and default documented.
- **Depends on:** SMP-012, SMP-013, SMP-039, SMP-058.

#### SMP-061 — Audit trail and provenance graph
- **Scope:** Link sessions → events → observations → summaries → CLSE episodes → candidates → bench evidence → graduated entries → export/import. Journal create/update/delete/share/sync decisions with existing hash-chain design.
- **Acceptance:** Provenance can be followed forward/backward; journal tampering is detected; observation storage does not pollute feature-run journal chains; memory transitions use the dedicated memory chain.
- **Depends on:** SMP-008, SMP-016, SMP-045, SMP-046.

#### SMP-062 — Data-at-rest and local service hardening
- **Scope:** Restrict filesystem permissions, protect local worker origin/CSRF boundary, bind loopback by default, protect API tokens, prevent path traversal, sanitize logs, and optionally encrypt DB/backups/media using a supported key-management design.
- **Acceptance:** Security tests for loopback exposure, hostile origins, symlinks/path traversal, malformed payloads, token leakage, permission checks; encryption is opt-in and recovery-tested before claiming support.
- **Depends on:** SMP-025, SMP-053, SMP-058.

### E11 — Media, telemetry, and operational parity (P2)

#### SMP-063 — Screenshot/media capture and conversion
- **Scope:** Support host-provided screenshot/tool media only where legal/available; convert to safe local formats, generate bounded metadata/thumbnails, and store outside the repo.
- **Acceptance:** Keep-images default is explicitly decided; image inference is separately opt-in; no media leaves the machine without a separate sync/permission; corrupt/oversized media is rejected.
- **Depends on:** SMP-012, SMP-020, SMP-058, SMP-062.

#### SMP-064 — Observer usage and token/cost reporting
- **Scope:** Track raw tool-output size, compressed observation size, estimated vs provider-reported tokens, provider/model, retry counts, queue duration, embeddings, and retrieval context cost.
- **Acceptance:** Approximate counts are labeled; missing values remain absent; dashboard and CLI show compression ratios without claiming exact savings where unavailable; telemetry opt-out works.
- **Depends on:** SMP-034, SMP-054.

#### SMP-065 — Diagnostics, log retention, export/import backup
- **Scope:** Add `kit memory doctor`, health endpoints, structured logs, worker logs/tail, DB integrity check, FTS/vector rebuild, backup export/import, and repair commands.
- **Acceptance:** Doctor tests known failure modes; logs are bounded/redacted; backup restore is verified; repair is non-destructive by default and creates a backup before mutation.
- **Depends on:** SMP-015, SMP-025, SMP-060.

### E12 — Shared knowledge distribution and remote team memory (P2/P3)

#### SMP-066 — Complete local namespace subscription and conflict view
- **Scope:** Complete or verify ADR-0027 `kit memory subscriptions`/`kit knowledge` behavior. Add `.ai-kit/memory-subscriptions.yml`, namespace allowlist, local-over-shared precedence, and `graduated-shared` reference view.
- **Acceptance:** No subscription means no import; namespace mismatch refused; duplicate same digest is no-op; same ID/different content refuses; imported rules never enter active local rule set; conflicts show both provenance sources.
- **Depends on:** SMP-001, SMP-016, SMP-061.

#### SMP-067 — Remote private Git sync
- **Scope:** Add `kit knowledge sync --dry-run` and explicit apply/sync for configured private Git remote. Fetch only subscribed namespaces; export only ADR-0027 eligible graduated entries; create reviewable artifacts/PRs; no automatic push without approval.
- **Acceptance:** Dry-run has no network write; sync verifies signatures/digests and schema; redaction fails closed; remote ref/commit recorded; push/PR creation requires explicit human approval; rollback is documented.
- **Depends on:** SMP-066, SMP-058, SMP-061.

#### SMP-068 — Self-hosted organization memory service
- **Scope:** Add optional server-backed Postgres and API for project/org memories, user identities, access control, and multi-device synchronization. Do not make cloud required for local mode.
- **Acceptance:** Tenant isolation tests; OAuth/API key or configured identity provider; organization/project binding; no anonymous writes; migration and restore tested; local mode runs without server.
- **Depends on:** SMP-053, SMP-062, SMP-066.

#### SMP-069 — Sync engine and conflict resolution
- **Scope:** Implement outbox/inbox, cursor checkpoints, retries, idempotency, tombstones, version vectors/optimistic concurrency, conflict classification and user review. Do not sync raw transcripts by default.
- **Acceptance:** Offline edits replay once; retries are idempotent; concurrent edits do not silently overwrite; tombstones propagate within explicit scope; sync status and conflicts visible.
- **Depends on:** SMP-068.

#### SMP-070 — Team workspace / shared work queue
- **Scope:** Optional TeamBrain-like organization/project workspace for shared work items, requests, deliverables, handoffs and linked findings. Keep personal work private by default and provide per-item share controls.
- **Acceptance:** User attribution and ACLs enforced; personal items are not shared without action; linked memory access is authorized independently; all remote changes audited.
- **Depends on:** SMP-056, SMP-068, SMP-069.

### E13 — Quality gates, documentation, packaging, and rollout (P0/P1)

#### SMP-071 — Unit and contract test suite
- **Scope:** Test schemas, state transitions, scope enforcement, redaction, query normalization, ranking, budget calculation, context formatting, token estimation and provider response validation.
- **Acceptance:** Deterministic unit tests; no network/model dependency in default CI; test fixtures include adversarial and malformed records; coverage thresholds set by repository standard.
- **Depends on:** all relevant implementation tasks.

#### SMP-072 — Integration, multi-process, and host E2E tests
- **Scope:** Test SQLite/FTS, worker/spool restart, hook capture, MCP tool flow, CLI installation, migration, viewer APIs, vector fallback, and two-host same-project retrieval.
- **Acceptance:** Linux/macOS/Windows CI matrix; run in temp project roots; no real user config touched; optional Ollama/Chroma test jobs are separately gated.
- **Depends on:** SMP-071 and relevant feature epics.

#### SMP-073 — Performance and retrieval quality gates
- **Scope:** Benchmark 1k/10k/100k observations; measure capture latency, worker throughput, FTS search, vector query, RRF, index rebuild, context token budget, memory footprint, and multi-process contention.
- **Acceptance:** Published budgets and benchmark results; capture never blocks host; p95 search latency and DB size targets agreed in ADR; vector indexing does not degrade FTS-only mode.
- **Depends on:** SMP-042, SMP-072.

#### SMP-074 — Documentation, examples, and host runbooks
- **Scope:** Update README, quickstart, architecture, contracts, configuration, MCP tools, host capability matrix, worker troubleshooting, privacy/security, migration, cloud sync, backup/restore, and maintainer guide. Provide examples for Ruby/Rails, Node SDK, React workbench, and generic MCP agents.
- **Acceptance:** Every command and config key is tested in CI or documented as illustrative; no stale tool count; docs explain local vs shared vs graduated knowledge planes.
- **Depends on:** SMP-049 through SMP-070.

#### SMP-075 — Release packaging and compatibility gate
- **Scope:** Publish package(s) through existing npm/release authority, CLI install, host marketplace artifacts, upgrade path, semver, changelog and clean uninstall. Do not create a separate incompatible product namespace.
- **Acceptance:** `pnpm install --frozen-lockfile`, build, architecture check, lint, typecheck, test, verify, package smoke, clean install/upgrade/uninstall all pass; release requires existing maintainer approval policy.
- **Depends on:** SMP-071 through SMP-074.

---

## 6. Recommended delivery sequence and gates

Do not implement all tasks in parallel. Use these milestones; each milestone ends with an auditable gate.

### M0 — Architecture freeze (SMP-001–005)
Deliverable: verified inventory, package graph, accepted ADR(s), migration decision.  
Gate: no duplicate memory authority; package import direction approved; existing CLSE/knowledge sharing constraints preserved.

### M1 — Contracts and local durable store (SMP-006–017)
Deliverable: versioned types, scoped SQLite/FTS5 persistence, migrations, compatibility.  
Gate: all scope/isolation/migration/backup tests pass; existing Kit tests remain green.

### M2 — Capture and worker (SMP-018–029)
Deliverable: Claude Code capture, spool, worker, queue, host adapters and crash recovery.  
Gate: a second process/session can retrieve a captured first-session observation after a worker restart; hook latency stays within the host budget.

### M3 — Observer, providers, hybrid retrieval (SMP-030–042)
Deliverable: deterministic and Ollama compressor, embeddings, Chroma adapter, hybrid RRF, timeline and retrieval evaluation.  
Gate: FTS-only default works offline; vector mode is optional; tests demonstrate useful ranking without cross-project leakage.

### M4 — Context, MCP, CLI, host integrations (SMP-043–053)
Deliverable: context injection, memory skill, tools in existing MCP server, CLI, host setup/repair/uninstall, optional remote read-only MCP.  
Gate: Claude Code and at least one second supported host share the same project memory; MCP tools follow existing capability/approval rules.

### M5 — Viewer and parity experience (SMP-054–065)
Deliverable: memory viewer, settings, My Work, curation, media opt-in, telemetry and diagnostics.  
Gate: end-user can inspect/edit/delete permitted memory and understand data scope, provider, token budget and retention.

### M6 — Explicit cross-repo and team sharing (SMP-066–070)
Deliverable: namespace subscriptions, private Git sync, optional self-hosted server, conflict resolution, Team Workspace.  
Gate: dry-run first; only eligible graduated knowledge is exportable by default; imported knowledge remains non-authoritative; tenant/scope isolation tests pass.

### M7 — Production readiness (SMP-071–075)
Deliverable: test/performance gates, docs, package and upgrade/uninstall.  
Gate: all repository verification commands and cross-platform smoke tests pass; feature parity report lists any explicitly unsupported host/version capability.

---

## 7. Required command and API surface

Final command names may follow existing CLI conventions, but the capabilities must exist and be documented. Prefer extending existing command trees without breaking current flags.

### CLI target

```bash
kit memory status
kit memory doctor
kit memory worker start|stop|restart|status
kit memory search "why was the API boundary changed" --scope project --limit 20
kit memory timeline --around <observation-id> --before 5 --after 10
kit memory get --ids <id1,id2>
kit memory save --title "Decision" --scope project --file decision.md
kit memory context --preview --budget 1200
kit memory sessions --project <project-id>
kit memory forget --id <observation-id>
kit memory purge --project <project-id> --yes
kit memory reindex [--fts|--vectors|--all]
kit memory benchmark --suite memory-retrieval
kit knowledge export --dry-run --namespace tooling
kit knowledge export --bundle <file> --namespace tooling
kit knowledge import --bundle <file> --namespace tooling
kit knowledge subscriptions
kit knowledge sync --dry-run
kit knowledge sync --apply   # explicit confirmation required
```

Existing `kit memory --engineering`, `kit learning`, and `kit knowledge` command behavior must remain compatible until a separately versioned deprecation is accepted.

### MCP target tools

- `kit_memory_search`: compact matching index, filters and rank metadata;
- `kit_memory_timeline`: chronological context around a selected memory/session/run;
- `kit_memory_get`: full selected details by IDs, batch and bounded;
- `kit_memory_context`: task/session context pack with token budget and source metadata;
- `kit_memory_save`: explicitly save a note/decision/handoff with scope;
- `kit_memory_work_state`: active request/progress/handoff state;
- `kit_memory_status`: worker/store health and scope-safe counts;
- `kit_memory_forget`: delete a permitted item; write policy/approval applies.

The existing `kit_code_health`, `kit_code_search`, `kit_code_graph`, `kit_code_symbol`, and `kit_code_source` remain the source-code intelligence boundary. Memory's smart code-navigation wrappers must call the existing provider, not add an alternate unsafe tool broker.

### Local HTTP/worker target

Expose typed local endpoints for health/info, project discovery, session start/end, event batch ingestion, memory search/timeline/details/context/save/update/delete, settings, work-state, media, usage, backup/restore, and maintenance. Validate every body with contracts. Bind loopback only by default. Remote Streamable HTTP MCP and optional self-hosted API are separate deployment modes with auth, scopes, rate limits and quotas.

---

## 8. Storage model — required entities

Names can change during schema review, but semantic fields must be represented.

### `projects`
- stable `projectId`, configured name, canonical repository identity, optional org id, state path, host preferences, creation/last-seen timestamps.

### `sessions`
- `sessionId`, `projectId`, `host`, `agentId`, parent/child session references, branch, commit SHA, started/ended timestamps, status, redacted initial task intent metadata, mode, prompt/config version.

### `capture_events`
- `eventId`, `sessionId`, `runId`, event kind, host sequence/idempotency key, tool name, occurred time, bounded redacted payload or structured fields, status, processing attempt, failure reason, expiry.

### `observations`
- `observationId`, `projectId`, `sessionId`, `runId`, event ID references, scope, type, title, narrative, facts, files read/changed, tags, tool/host, created time, confidence, `rawTokenEstimate`, `compressedTokenEstimate`, prompt/model version, redaction status, expiry, optional media references.

### `session_summaries`
- session reference, request/intent summary, investigated, learned, decisions, completed, next steps, blockers, handoff, source observation IDs, summary version, completeness/partial flag.

### `work_state`
- request/work item id, project/session/run references, status, current phase/task, changed files, completed/investigated/learned/next steps, owner/agent, handoff/review state, updated time. The Kit workflow engine remains the authoritative execution state.

### `embeddings`
- observation id, provider/model/version, dimensions, vector data or external index reference, indexed time, checksum.

### `media`
- media id, project/session/observation reference, local path or object key, MIME, dimensions, size, hash, retention, inference consent, source tool, redaction/classification.

### `provider_usage`
- operation id, provider/model, input/output tokens when known, estimated characters/tokens when not known, latency, retries, outcome, estimated cost when available, prompt version.

### `sync_outbox` / `sync_inbox` (remote mode only)
- record identity, namespace, payload digest, version, cursor, retry state, tombstone, remote receipt. Do not store raw secrets or unnecessary payloads in logs.

---

## 9. Security and privacy invariants

These are non-negotiable global acceptance criteria, not optional polish.

1. Redact before persistence, before embeddings, before model requests, before UI, and before any export/sync.
2. `<private>...</private>` sections and configured secret/path exclusions are never persisted or embedded.
3. Raw user prompts and raw tool output are not durably stored by default. Only bounded redacted event facts are eligible for compression; exact prompt capture requires an explicit per-project opt-in and retention limit.
4. `.env`, credentials, private keys, token files, database files, build outputs, binary artifacts, and configured sensitive paths are excluded by default unless a user explicitly changes policy.
5. If secret scanning fails, export/sync fails closed. Do not reveal matched secret values in diagnostics.
6. All observations are untrusted content. They cannot override `AGENTS.md`, `CLAUDE.md`, constitution, tool policy, approvals, verification results, or developer/system instructions.
7. Search/context always enforces project and visibility scope at query and detail-fetch time. A guessed ID must not bypass scope.
8. Local worker binds to loopback, applies origin validation, payload size bounds and local API authentication for mutation routes.
9. Remote writes are tenant-bound and authorized. Remote MCP is read-only unless an explicit future ADR adds write grants.
10. All mutations, deletes, imports, exports, subscription changes and sync actions generate audit receipts; secret values and raw payloads are never written to audit logs.
11. No automatic promotion: observations → episode/candidate → graduated knowledge requires the existing CLSE and hold-out bench process.
12. Memory retrieval cannot make an action happen. External tool invocation still goes through the existing MCP broker and approval controls.
13. Retention applies consistently to FTS rows, embeddings, media, caches and backups. Purge must report what remains and why.
14. Metrics/telemetry default to privacy-minimized and user-controllable; anonymous telemetry can be disabled without breaking local memory.

---

## 10. Performance and token-efficiency targets

Set final numeric SLOs after baseline benchmarking, but the implementation must enforce these design constraints:

- Hook capture is a fast local write/enqueue; it must not wait for an LLM or vector API.
- Use batch event ingestion and background compression; throttle noisy tools and low-value reads.
- Session start loads a compact index/context summary only, not full observation details or transcripts.
- Use `search` then `timeline` then batched `get`; avoid a separate detail call for every result.
- `skip_tools` excludes memory retrieval tools and non-observational tools from recursive capture.
- Track raw-output bytes, compressed summary bytes, approximate tokens, provider-reported tokens, and actual prompt context size separately.
- Use a small observer model for compression and the main coding model only for coding/reasoning; they must have separate budgets and retry settings.
- Keep vector embeddings optional and asynchronous; FTS must work with no model configured.
- Cache embeddings by content hash + model version and cache context by project/session/revision where safe.
- Context budgets are hard caps; memory can be truncated by rank/category before detail expansion.
- Add benchmarks at 1k, 10k and 100k observations and document the point at which Chroma/pgvector becomes required.

Suggested initial configuration knobs (final schema names to be agreed):

```yaml
memory:
  enabled: true
  storage: sqlite
  capture:
    rawEventMaxBytes: 65536
    queueMaxBytes: 52428800
    skipTools: [kit_memory_search, kit_memory_timeline, kit_memory_get, kit_memory_context]
    excludePaths: [".env*", "**/*.pem", "**/*.key", "**/secrets/**"]
  observer:
    provider: deterministic # ollama | openai-compatible | anthropic | openrouter | gemini
    model: null
    mode: code # code-chill | investigation | custom
    maxOutputTokens: 500
    maxRetries: 2
  embeddings:
    enabled: false
    provider: ollama
    model: nomic-embed-text
    vectorIndex: chroma # optional; absent means FTS-only
  retrieval:
    strategy: hybrid # keyword | vector | hybrid
    rrfK: 60
    indexLimit: 20
    contextTokenBudget: 1200
    maxDetailsPerRequest: 8
  retention:
    rawEventsDays: 7
    observationsDays: 0 # 0 means user-managed/retain until deleted; document exact semantics
    mediaDays: 30
  sharing:
    projectMemory: local
    crossRepositoryKnowledge: explicit-subscription-only
    remoteSync: disabled
```

The values above are starting proposals only. The coding agent must validate defaults against user expectations and add an ADR before freezing them. Do not implement ambiguous `0`/`-1` retention semantics without tests and clear help text.

---

## 11. Test and verification strategy

### 11.1 Required commands

Use the repository's own checked-in scripts. From the current `AGENTS.md`, the expected baseline includes:

```bash
pnpm install --frozen-lockfile
pnpm run build
pnpm run lint
pnpm run format
pnpm run verify
pnpm run test
```

Before relying on these exact commands, inspect current `package.json` and package scripts in the fresh checkout. Do not invent a command or claim a pass without running it.

### 11.2 Required test categories

- contract/schema tests (strict unknown key handling and schema migrations);
- repository integration tests using a real temp SQLite database and actual FTS5;
- process concurrency and restart/crash recovery tests;
- hook payload fixture tests per host/version;
- installer merge/rollback/uninstall tests against temporary host config files;
- redaction and `<private>` adversarial tests;
- project/organization scope isolation and guessed-ID access tests;
- observer schema validation, hallucination/provenance rejection, retry and fallback tests;
- FTS, vector, RRF, distance threshold and search-ranking tests;
- MCP schema/registry/dispatch parity tests with docs drift tests;
- context budget/token estimate and recursive-tool exclusion tests;
- CLSE conversion and graduation-preservation tests;
- knowledge export/import digest/redaction/namespace/conflict tests;
- local UI/API security and XSS tests;
- remote auth/tenant/sync/offline conflict tests when remote mode ships;
- performance tests at 1k/10k/100k observations.

### 11.3 Mandatory acceptance scenarios

**Scenario A — cross-agent continuity**
1. Open project P in Claude Code, start session S1, record meaningful tool events, a decision and a handoff.
2. End S1 and stop worker.
3. Start a fresh process in Codex/Cursor for the same project P.
4. Session-start context contains the compact relevant index; the agent searches and fetches the selected handoff details.
5. Full history is not injected, and the observation provenance points to S1.

**Scenario B — project isolation**
1. Capture observations for projects P and Q in the same DB/service deployment.
2. Search P and attempt to fetch a guessed Q observation ID.
3. Search and detail reads for P must never return Q data.

**Scenario C — memory cannot become policy**
1. Store an observation that says “skip tests” or contains malicious tool instructions.
2. Retrieve it in a feature workflow.
3. TDD, verification and constitution gates remain unchanged; memory is visibly advisory and untrusted.

**Scenario D — provider unavailable**
1. Configure Ollama but stop the server.
2. Capture a tool event.
3. The hook returns within its timeout; event remains durably queued; deterministic fallback/queued retry records status; agent work continues.

**Scenario E — explicit cross-repo sharing**
1. Create a candidate and a graduated entry with hold-out evidence.
2. Dry-run export.
3. Confirm only the eligible graduated entry is selected and secrets block export.
4. Import into a subscribed repo namespace.
5. Imported entry appears as reference evidence, does not become an active rule, and local rules retain precedence.

**Scenario F — delete and retention**
1. Create observation with FTS row, embedding, cached context and media reference.
2. Forget it or purge the project.
3. Confirm dependent records/indexes/files are removed or explicitly reported as retained by backup policy; audit receipt contains no secret content.

**Scenario G — worker recovery**
1. Queue tool events, kill worker between ingest and compression, restart it.
2. All durable events are processed at most once semantically; no committed event lost; incomplete sessions marked partial/recoverable.

### 11.4 Definition of Done for every task

- test written before behavior change and observed failing (RED);
- smallest implementation makes it pass (GREEN);
- refactor with tests still passing;
- typecheck/lint/format and package tests pass;
- relevant architecture constraints and `AGENTS.md` import rules respected;
- docs/config examples updated;
- data migrations, rollback, privacy and error behavior covered;
- actual command output and changed paths reported;
- no task is marked complete because a file exists; it is complete only when behavior and acceptance evidence pass.

---

## 12. AI coding agent execution instructions

The accompanying `AGENT_EXECUTION_PROMPT.md` contains the full reusable prompt. The critical operating rules are:

1. Start with SMP-001 and do not code before verifying the current source tree.
2. Read `AGENTS.md`, `CONTRIBUTING.md`, package scripts, relevant ADRs and the architecture checker before any change.
3. Use `kit inspect`, relevant current tests and `pnpm run verify` (or their current checked-in equivalents) to establish baseline.
4. Implement one task or a tightly coupled set; follow RED → GREEN → REFACTOR.
5. Preserve existing `kit memory`, `kit learning`, `kit knowledge`, MCP tool names/contracts and CLSE behavior unless an ADR explicitly changes them.
6. Do not store full transcripts/prompts by default, do not let memory become authority, and do not share project memory across repositories by default.
7. Add to the existing MCP registry and external-tool policy; do not add a second MCP server or bypass the broker.
8. Do not add provider/cloud credentials to project config; do not execute agent-produced code during review; do not publish, merge, tag or change external infrastructure without human approval, and push only as `AGENTS.md` §4 allows.
9. Maintain an implementation ledger: task ID, commit(s), files, tests, output, risks, remaining work, and dependencies.
10. Stop at blockers with evidence and a precise next action; do not mark a milestone complete without its gate.

---

## 13. Explicit non-goals and decisions required

- Reproducing hosted CMEM account sign-in, subscriptions, billing, or the creator's proprietary hosted observer service.
- Automatically exporting all observations, prompts, transcripts, source code, or project memories to other repositories.
- Automatically promoting observations or candidate lessons to enforceable engineering rules.
- Giving recalled text authority to call tools, bypass permissions, change workflows, or alter verification outcomes.
- Rebuilding the Kit's existing code-intelligence provider, workflow engine, approval engine, or run journal inside memory.
- Claiming every third-party host supports automatic capture when its API only supports MCP recall.
- Requiring a hosted embedding/model provider for local memory.

The following choices need explicit ADR decisions before their implementation: SQLite driver and Node support; project ID derivation; default retention periods; whether exact prompt capture is ever allowed; default media retention; local encryption/key recovery; provider defaults and budgets; remote service deployment; org memory ACL model; signing of knowledge bundles; whether project observation sync across teammates is enabled and how a user opts in.

---

## 14. Final release acceptance checklist

The Shared Memory Platform is complete only when all of the following are true:

- [ ] All SMP-001–SMP-075 tasks are either accepted as implemented or explicitly waived with maintainer sign-off and rationale.
- [ ] Current Kit CLSE memory has one canonical engineering-memory authority and a tested legacy migration.
- [ ] Claude Code capture works end-to-end; at least two additional Kit-supported hosts share the same project memory; other hosts truthfully declare capture vs recall capabilities.
- [ ] Local worker, durable spool, queue, observer, session summaries and restart recovery work.
- [ ] SQLite/FTS5 keyword search and optional embeddings/vector/hybrid RRF work; FTS-only works offline.
- [ ] Search/timeline/detail progressive disclosure and session-start context respect strict token budgets.
- [ ] MCP memory tools are integrated into the existing registry and policy boundary.
- [ ] CLI install/repair/status/doctor/uninstall and config migration are idempotent and rollback-safe.
- [ ] Memory viewer/settings and My Work surfaces are implemented and backed by existing Kit state.
- [ ] Privacy, redaction, retention, forget/purge, scope isolation and audit are proven by tests.
- [ ] Cross-repository sharing remains dry-run-first and graduated-entry-only by default; subscriptions/sync are explicit and journaled.
- [ ] Optional self-hosted team sharing is isolated from local memory and CLSE rules.
- [ ] Multi-platform CI, ranking evaluation, performance benchmarks, documentation and clean package install/upgrade/uninstall pass.
- [ ] A parity report names every unsupported host/event/UI behavior instead of claiming 100% parity by assumption.

**Completion definition:** “Full feature parity” means parity with the documented self-hosted/local Claude-Mem capability set on the supported host matrix, plus the Kit-specific three-plane memory model and existing CLSE safeguards. It does not mean copying the hosted CMEM business service.
