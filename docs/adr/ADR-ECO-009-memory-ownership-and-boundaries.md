# ADR-ECO-009: Shared memory ownership and cross-repository boundaries

Status: accepted (MEM-017, 2026-12-16)
Date: 2026-12-16
Supersedes: ADR-0031 §§ 1, 2, 4 (and conflicting ownership statements in ADR-0025, SMP-005, ARCHITECTURE.md, ECOSYSTEM_INTEGRATION_SPEC.md, and RAILS_CAPABILITY_SPEC.md)
Related ADRs: ADR-0025, ADR-0026, ADR-0027, ADR-0030, ADR-0031, ADR-0038, ADR-0047, ADR-ECO-001, ADR-ECO-005, ADR-ECO-007
Related tasks: MEM-017, MEM-018, MEM-019, MEM-009, KIT-012, NEX-006

## Context

Prior ecosystem records gave conflicting ownership for persistent cross-session and cross-agent memory:

- `ADR-0031` (§§ 1, 2, 4) and `SMP-005` (`docs/implementation/shared-memory/SMP-005-prototype-disposition.md`) designated a planned `packages/memory` inside `agentic-sdlc-kit` as the sole memory authority, treating the standalone `agent-memory-kit` repository as an algorithm-only source whose storage and MCP surface were discarded.
- Meanwhile, `agent-memory-kit` (`shubhamtaywade82/agent-memory-kit`) implemented persistent SQLite/FTS5 storage, schema migrations, project-identity binding, host lifecycle capture, MCP tools, and the `AgentMemoryPort` adapter implementing `@agentic-sdlc-kit/contracts`'s `MemoryPort` interface (`packages/contracts/src/control-plane/ports.ts`).
- `ADR-ECO-001` and `ecosystem/registry.json` did not yet list `agent-memory-kit`, leaving Kit, Nexum, and downstream documents split between a planned `packages/memory` in the Kit and the standalone `agent-memory-kit`.

Keeping two competing authorities violates the `ADR-ECO-001` rule (**one capability → one authoritative implementation → one supported distribution path → many consumers**).

## Decision

`agent-memory-kit` is the **single authoritative owner** of shared, cross-session, and cross-agent memory across the ecosystem.

### 1. Canonical Ownership Boundaries

| Repository                   | Authoritative responsibility                                                                                                                                            | Must not own                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `agent-memory-kit`           | Persistent shared memory, observations, learnings, retrieval, memory storage, and adapters (`AgentMemoryPort`)                                                          | Lifecycle gates, verification truth, policy/rule graduation, or runtime execution checkpoints |
| `agentic-sdlc-kit`           | Lifecycle state, task journals, evidence, and governance records (plus leaf contracts in `@agentic-sdlc-kit/contracts` and CLSE graduation gates per ADR-0030/ADR-0038) | A second shared-memory store (`packages/memory` or an independent shared `memory.db`)         |
| `nexum`                      | Runtime state, execution checkpoints, and runtime recovery                                                                                                              | Shared-memory storage or Kit lifecycle/evidence authority                                     |
| `nexum` + `agentic-sdlc-kit` | Consume shared memory exclusively through versioned adapters and contracts (`MemoryPort` / `AgentMemoryPort`)                                                           | Direct imports of `agent-memory-kit` storage internals or raw SQLite file reads/writes        |

**No second authoritative shared-memory implementation is permitted.** Neither `agentic-sdlc-kit` nor `nexum` may introduce or maintain a competing cross-session shared-memory engine or database.

### 2. Supersession of ADR-0031 and Historical Alignment

This ADR supersedes **ADR-0031 §§ 1, 2, and 4**:

- **ADR-0031 §1 (One authority)** — superseded. `agent-memory-kit` owns persistent shared memory storage and retrieval; `agentic-sdlc-kit` retains lifecycle/task journals, evidence, protected lessons (`ADR-0038`), and CLSE graduation records (`ADR-0025`/`ADR-0030`).
- **ADR-0031 §2 (Derived search index)** — superseded. `agent-memory-kit` owns its SQLite/FTS5 store and index lifecycle directly rather than acting as a secondary projection over Kit JSON files.
- **ADR-0031 §4 (Package boundary / `packages/memory`)** — superseded. `agentic-sdlc-kit` does not create `packages/memory` as a local storage authority; shared memory enters Kit and Nexum through the versioned contract/adapter boundary defined in §3 below.

Historical records (`ADR-0031`, `ADR-0025`, `SMP-005`) are preserved for auditability and annotated with supersession references to this ADR rather than deleted. The non-ownership safety and retrieval principles of `ADR-0031` remain in effect under `agent-memory-kit` ownership:

- Persisted project identity (`projectId`), never working-directory path identity (`ADR-0031` §3).
- Deterministic FTS5 keyword search by default with optional local loopback Ollama embeddings via `ollama-sdk` (`ADR-0031` §§ 6–7).
- Memory is untrusted advisory evidence, never an enforceable rule or gate bypass (`ADR-0025`, `ADR-0030`, `ADR-0031` §9).
- Node `>=22` floor and pinned production SQLite driver, avoiding experimental `node:sqlite` in production (`ADR-0031` §10).
- Fail-closed corrupt-store handling and zero writes during `--dry-run` (`ADR-0031` §11).

### 3. Versioned `AgentMemoryPort` Integration Boundary

Shared memory is consumed strictly through a versioned contract-and-adapter boundary:

1. **Leaf contract (`@agentic-sdlc-kit/contracts`)**: `packages/contracts/src/control-plane/ports.ts` defines the versioned `MemoryPort` interface (`recall(q: MemoryQuery): Promise<MemoryRecord[]>`, `commit(r: VerifiedMemoryRecord): Promise<void>`) and associated types (`MemoryQuery`, `MemoryRecord`, `VerifiedMemoryRecord`).
2. **Authoritative adapter (`agent-memory-kit`)**: `agent-memory-kit` (`src/adapters/memory-port.ts`) exports the versioned `AgentMemoryPort` implementation of `MemoryPort`, bound to an explicit persisted `projectId` (`ProjectScopeError` on namespace mismatch) and enforcing secret-redaction checks at the `commit` boundary.
3. **Consumer wiring (`agentic-sdlc-kit` and `nexum`)**:
   - Kit and Nexum depend only on pinned, published versions of `@agentic-sdlc-kit/contracts` and `agent-memory-kit` (`ADR-ECO-007`), wired at composition roots via `MemoryPort` / `AgentMemoryPort`.
   - Consumers MUST NOT read or write `agent-memory-kit`'s SQLite database files directly, bypass `AgentMemoryPort` scoping, or embed a local SQLite memory clone.
   - Kit retains sole authority to decide `VerifiedMemoryRecord` promotion and CLSE rule graduation (`ADR-0030`); `AgentMemoryPort` persists only verified records submitted through the port and marks unreviewed observations as `review_status: 'pending'`.
   - **Shared memory vs. runtime checkpoints**: `AgentMemoryPort` stores cross-session observations, learnings, and verified knowledge. `nexum` keeps execution state, step checkpoints, and crash/resume recovery state in its own runtime checkpoint store (`nexum`), never mixing raw runtime checkpoints into shared memory. `agentic-sdlc-kit` keeps feature/fix workflow journals, criteria locks, verification evidence, and governance records under `.ai-kit/`.

### 4. Migration and Legacy Compatibility

Existing memory stores MUST be preserved during migration. No migration step may overwrite, truncate, or silently discard existing user or project memory data:

- **Non-destructive migration invariant**: Legacy data is migrated additively or copy-forward into a new versioned schema/store while retaining original files intact until verified.
- **Legacy-memory compatibility**:
  - **Kit legacy stores**: Existing Kit `MemoryEntry` (`state/memory.json`) and `EngineeringMemoryEntry` (`engineering-memory.json` under `kitStateRoot()` or `.ai-kit/` fallback) remain readable via Kit compatibility loaders (`ADR-0025`). Kit-side governance/learning artifacts (`protected-lessons`, `ADR-0038`, and graduated CLSE rules, `ADR-0030`) stay in Kit governance storage; only shared cross-session observations/learnings migrate to `agent-memory-kit` via explicit dry-run-capable import tooling.
  - **`agent-memory-kit` legacy stores**: Legacy path-keyed databases migrate to persisted `projectId` identity bindings (`migrate-identity --dry-run` and additive SQLite schema migrations with quarantine for malformed records) without dropping observations or session history.
- **Migration responsibilities**:
  - **`agent-memory-kit`**: Owns SQLite schema migrations, `projectId` identity binding, fail-closed corrupt-store detection/quarantine, `--dry-run` import/migration paths, and `AgentMemoryPort` contract conformance.
  - **`agentic-sdlc-kit`**: Owns non-destructive compatibility reads and export/handoff of legacy Kit `MemoryEntry` / `EngineeringMemoryEntry` records into `agent-memory-kit` via `AgentMemoryPort` / documented import contracts, keeps lifecycle journals/evidence/governance records separate, and removes `packages/memory` as a planned local storage authority.
  - **`nexum`**: Keeps runtime execution state, checkpoints, and recovery in Nexum's runtime store, removes any assumption of writing shared memory outside `AgentMemoryPort`, and integrates shared memory solely through the versioned `AgentMemoryPort` / `MemoryPort` boundary.

### 5. Integration Readiness Gate (MEM-018 and MEM-019)

Shared-memory integration into `agentic-sdlc-kit` (`KIT-012`) and `nexum` (`NEX-006` / `MEM-009`) **MUST NOT be marked ready or enabled by default** until both prerequisite verification tasks pass:

1. **MEM-018 (`MemoryPort` / `AgentMemoryPort` conformance)**: Proves `--dry-run` import makes zero writes, corrupt stores fail closed (never treated as empty), and unreviewed recall returns `review_status: 'pending'` (tests `T-01` through `T-07`).
2. **MEM-019 (Compliance and security gaps)**: Resolves the production SQLite driver (no experimental `node:sqlite` in production), enforces loopback-only model/embedding providers through `ollama-sdk`, enforces persisted `projectId` identity binding, and locks exact version pins across consumers (tests `T-08` through `T-12` and `T-18`).

## Consequences

- `agent-memory-kit` is registered as a canonical ecosystem repository with capability `shared-memory` in `ecosystem/registry.json` (`ADR-ECO-005`) and `ADR-ECO-001`.
- `ADR-0031` §§ 1, 2, 4 and the conflicting `SMP-005` / `ARCHITECTURE.md` / `ECOSYSTEM_INTEGRATION_SPEC.md` / `RAILS_CAPABILITY_SPEC.md` statements are marked superseded by `ADR-ECO-009` while preserving their historical records.
- Downstream integration tasks (`MEM-018`, `MEM-019`, `MEM-009`, `KIT-012`, `NEX-006`) share one unambiguous architecture boundary and readiness gate.
