# ADR-0031: Project agent memory plane has one authority, derived search, and opt-in embeddings

Status: Accepted (maintainer decisions DR-1 to DR-5, 2026-12-08); **sections 1, 2, and 4 superseded by [ADR-ECO-009](./ADR-ECO-009-memory-ownership-and-boundaries.md) (2026-12-16)**
Date: 2026-12-08
Related ADRs: ADR-0004, ADR-0017, ADR-0024, ADR-0025 (amended by this record), ADR-0026, ADR-0027, ADR-0030, ADR-ECO-009
Related issues: #50 (shared memory)
Related plan: `docs/implementation/shared-memory/` (SMP-003 to SMP-005)

> **Supersession notice (MEM-017, 2026-12-16):** Sections **1 (One authority)**, **2 (Derived search index)**, and **4 (Package boundary / `packages/memory`)** of this ADR are **superseded by [ADR-ECO-009](./ADR-ECO-009-memory-ownership-and-boundaries.md)**. Under ADR-ECO-009, `agent-memory-kit` is the single authoritative owner of persistent shared, cross-session, and cross-agent memory, and `agentic-sdlc-kit` + `nexum` consume shared memory exclusively through the versioned `AgentMemoryPort` / `MemoryPort` contract boundary (gated on MEM-018 and MEM-019). The historical text below is preserved for auditability; non-ownership safety, retrieval, Node floor (`>=22`), and graduation-gate principles remain governed by ADR-ECO-009 §2.

## Context

An external shared-memory product (`claude-mem` 17.2.6) stores observations in SQLite with FTS and
offers vector search. That product is the reference for parity, not the design for the kit. The kit
already has a canonical memory record, `EngineeringMemoryEntry` (ADR-0025), a persisted file under
`kitStateRoot()`, and a graduation gate (ADR-0030). Three gaps must be closed before a memory plane is
built on top: the legacy `MemoryEntry` file still has defects (D1 to D4 in the M0 audit), the project
identity is a literal string, and the package boundary is undecided.

## Decision

1. **One authority (superseded by ADR-ECO-009).** `EngineeringMemoryEntry` records in `engineering-memory.json`, under
   `kitStateRoot()`, are the only memory authority. Every write goes through the canonical writer
   (`writeEngineeringMemory`). Nothing else persists memory content.

2. **Derived search index (superseded by ADR-ECO-009).** A SQLite database with FTS5 may hold a search index over the canonical
   entries. The index is a projection. It is rebuilt from the canonical file, it can be deleted at any
   time, it is never read as authority, and it holds no field that the canonical file lacks. An
   independent `memory.db` with its own schema or its own writes is prohibited (SMP-005).

3. **Scopes and project identity.** `project` is the default scope. Its identity is `projectId`: a
   value generated once, persisted in the kit state root, and never derived from the path or the working
   directory. `organization` and `global` are valid scopes, but no migration creates them. Migration
   never writes the literal `"project"` as an identity (D4). `projectId` is added to
   `EngineeringMemoryEntry` as an additive field through a `schemaVersion` bump to 2, with a migration
   that assigns it (DR-4).

4. **Package boundary (superseded by ADR-ECO-009).** The memory plane lives in a new `packages/memory`, which imports only
   `@agentic-sdlc-kit/contracts`. It receives paths and entries from the composition root and does not
   import `core`. `packages/cli` composes `core`, `contracts` and `memory`. `packages/core` stays
   runtime-independent and does not import `memory`. Plugins do not import `memory` or any storage module;
   capture goes through the CLI (DR-5). The architecture checker gains `memory` in the same change that
   creates the package, and `AGENTS.md` §2 is updated in that change.

5. **Ports.** Schemas and port interfaces live in `packages/contracts`. Implementations live in
   `packages/memory`. The ports are `MemoryStorePort` (read canonical entries by scope and tag),
   `MemoryIndexPort` (rebuild and query the derived index), and `EmbeddingProviderPort` (optional
   `embed(texts)` that returns vectors together with `model` and `dimensions`). Every port method returns
   a `Result`. None of them throws across the boundary.

6. **Retrieval (amends ADR-0025 item 5).** Scope and tag filters run first. Then FTS5 full-text match
   produces the keyword ranking. If an embedding provider is configured and available, its ranking is
   fused with the FTS ranking by Reciprocal Rank Fusion, with `k = 60` as a named constant. If the provider
   is missing or fails, retrieval returns FTS results only, and the output says that embeddings were not
   used. Keyword search never depends on embeddings.

7. **Provider boundary (DR-2).** The default is no embedding provider. The only opt-in provider is a
   local Ollama endpoint on loopback. Hosted or cloud embedding providers are prohibited without a new
   ADR, because they send engineering memory off the machine. Vectors are derived data. They are stored in
   the index with `model` and `dimensions`. A change of model invalidates them, and they are rebuilt.

8. **Cross-repository sharing (ADR-0027, unchanged).** Only graduated entries (ADR-0030), with their
   hold-out bench delta, are exportable. Index rows and vectors never leave the repository. Imported
   entries stay in a per-namespace store and never enter canonical memory.

9. **Rule gate (ADR-0030, unchanged).** Memory is evidence, never an enforceable rule. Graduation
   requires the hold-out gate in `DEFAULT_GRADUATION_POLICY` (`minHoldoutRuns` 100). The memory plane adds
   no path around that gate.

10. **Runtime floor and driver (DR-1).** The repository floor is Node `>=22`, which matches the CI
    matrix (Node 22 and 24). Raising the `engines` field and updating `AGENTS.md` §1 is part of SMP-004.
    The production SQLite driver is a pinned native driver. It is chosen only after the SMP-004 spike
    passes on Node 22 and 24 across ubuntu, macOS and Windows. `node:sqlite` is not used in production: it is
    experimental, and the plan forbids it without an ADR. Adding the native dependency needs its own
    recorded approval. This ADR adds no dependency.

11. **Prohibited behavior.**
    - A second authority, or any write that exists only in the index.
    - Reading a corrupt canonical file as empty, or overwriting one (D2).
    - Any write during `--dry-run` (D1).
    - Writing canonical data under `.ai-kit` after the one-release read fallback ends (D3).
    - Sending memory content to any network endpoint from the memory plane.
    - Plugin or host code importing storage or the memory package directly.

12. **Migration (DR-3).** Canonical files resolve through `kitStateRoot()`. A one-release read fallback
    to `.ai-kit` is kept for the legacy files. A migration writes a new file and keeps the original (ADR-0025
    item 2). Nothing is rewritten in place.

## Consequences

- ADR-0025 is amended (items 3 and 5) and accepted. The amendment is recorded in that file.
- This ADR creates no code and adds no dependency. Implementation is staged: SMP-004 (package spike and
  checker change), D3 (state root), D4 (`projectId` and the schema bump), then the index and retrieval.
- `AGENTS.md` §1 (Node floor) and §2 (import invariants) must change in the same change that raises the
  floor and creates `packages/memory`.
- The memory plane cannot ship a rule. The only path from memory to policy stays ADR-0030.

## Not decided by this record

- DR-6 (worker model and Bun), DR-7 (media default), DR-8 (host scope), DR-9 (exact prompt capture) and
  DR-10 (which workflow records experiences). Each stays open until the maintainer decides it.
- Acceptance of ADR-0026, ADR-0029 and ADR-0030, which are implemented but still Proposed. Their status is
  a separate maintainer decision.

## Alternatives considered

- **Independent `memory.db` (upstream model)**: rejected. It creates a second authority, which ADR-0025
  already forbids.
- **Vector-first retrieval**: rejected. Rankings would not be deterministic, filter-first retrieval would
  be lost, and keyword search would stop working offline.
- **Hosted embedding providers**: rejected. They send engineering memory off the machine.
- **Memory engine inside `core`**: rejected. SQLite is not runtime-independent, and `core` must stay
  deterministic (ADR-0004).
- **Node 20 floor**: rejected. The CI matrix already runs Node 22 and 24, and `node:sqlite` is not a
  production option on either.
