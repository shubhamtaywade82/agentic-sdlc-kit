# ADR-ECO-009: Agent memory ownership

Status: accepted (MEM-017, 2026-12-16); section 5 added 2026-12-26 (backlog decisions D2 and D6)
Date: 2026-12-16
Related ADRs: ADR-0025, ADR-0027, ADR-0030, ADR-0031 (sections 1, 2 and 4 superseded by this record), ADR-ECO-001, ADR-ECO-005

## Context

Shared, cross-session and cross-agent memory must have one authoritative owner. Earlier statements in
ADR-0031 sections 1, 2 and 4 described the kit as the sole memory authority. That conflicted with the
ecosystem decision that `agent-memory-kit` is the durable memory implementation behind `MemoryPort`
(NEMESIS_PROGRAM.md §1.2, RP-10). This ADR reconciles that conflict.

## Decision

`agent-memory-kit` is the single authoritative owner of shared, cross-session and cross-agent memory.

Ownership boundaries:

| Repository | Responsibility |
| --- | --- |
| agent-memory-kit | Persistent shared memory, observations, learnings, retrieval, memory storage and adapters |
| agentic-sdlc-kit | Lifecycle state, task journals, evidence and governance records |
| nexum | Runtime state, execution checkpoints and runtime recovery |
| nexum + kit | Consume shared memory through versioned adapters/contracts |

No second authoritative shared-memory implementation is permitted. The kit's `engineering-memory.json`
canonical record (ADR-0025, ADR-0031) is superseded for shared memory by `agent-memory-kit` behind
`MemoryPort`; the kit retains lifecycle/evidence authority.

## Supersession of ADR-0031

ADR-0031 sections 1, 2 and 4 are superseded by this ADR for shared memory ownership. ADR-0031
remains the record for derived search, scopes, ports, retrieval, provider boundary, rule gate and
migration inside the kit's legacy memory plane until MEM-018 and MEM-019 complete.

## Migration and compatibility

- Existing memory data is preserved during migration; no data is deleted.
- Shared memory (agent-memory-kit) is distinct from runtime checkpoints (nexum) and from kit lifecycle
  state and task journals.
- Legacy kit memory stores remain readable for one release under the ADR-0025/ADR-0031 fallback rules.
- Kit and nexum are responsible for consuming shared memory only through the versioned
  `AgentMemoryPort`/`MemoryPort` boundary.
- agent-memory-kit is responsible for storage, retrieval and adapter implementation.
- MEM-018 and MEM-019 must pass before shared-memory integration is considered ready.

## 5. Readiness gate: MEM-018 and MEM-019

The owner approved this section on 2026-12-26.

Shared-memory integration in the kit and in nexum is not marked ready, or turned on by default, until
MEM-018 and MEM-019 both pass on agent-memory-kit `main`. Passing means every check below has a named
test that runs in required CI on Linux and Windows and passes at a recorded commit, with only listed
platform skips. Whether each check passes today is recorded in agent-memory-kit
`docs/SECURITY_EVIDENCE_MATRIX.md`, not here.

M18-01 to M18-08 define MEM-018 and replace the earlier T-01 to T-07 list. Tests in agent-memory-kit may
keep their T names if its matrix maps them to the IDs below.

### MEM-018: `MemoryPort` conformance and review state

| ID | Requirement | Evidence that passes it |
| --- | --- | --- |
| M18-01 | Every `--dry-run` path writes nothing to the store or its files | A test compares the store bytes and the file list before and after |
| M18-02 | A corrupt store fails closed and is never read as empty | `STORE_CORRUPT` tests |
| M18-03 | A read-only store serves reads, refuses writes and runs no DDL on read | `READ_ONLY` tests, including a read of a review decision |
| M18-04 | Recall of an unreviewed record returns `pending` | A recall test |
| M18-05 | Review decisions are stored through a numbered migration, survive a restart and come back from recall | A migration test and a recall test |
| M18-06 | Recall across projects or namespaces is refused | `ProjectScopeError` tests |
| M18-07 | `MemoryPort` types come from `@agentic-sdlc-kit/contracts` and pass the contract tests | The contract and port tests |
| M18-08 | A repository `.mcp.json` cannot drop read-only mode, swap `apiKeyEnv`, or override `command`, `args` or `NODE_OPTIONS` in a kit-governed run | A host test in the kit, which owns host trust |

### MEM-019: production and provider rules

| ID | Requirement | Evidence that passes it |
| --- | --- | --- |
| M19-01 | Providers come only from the user's own config. Allowed: `https` to a host the user configured, and plain `http` to a loopback host. Private-network hosts need `allowPrivateNetwork` in the user's config, off by default. Redirects are refused, a credential goes only to its configured origin, and key literals are refused. Link-local and metadata addresses are always refused | Provider tests, including one that `allowPrivateNetwork` is off by default |
| M19-02 | One owner for model transport: agent-memory-kit reaches Ollama through ollama-sdk, once ollama-sdk has the M19-01 checks | An import check |
| M19-03 | The production driver is `node:sqlite` on Node 22.16.0 or later, accepted although Node 22 still marks it experimental | The `engines` floor, and CI on that floor and on Node 24 |
| M19-04 | The project id is persisted for non-git folders too, and `AGENT_MEMORY_DB` cannot change scope in a governed run | Identity tests for both |
| M19-05 | `@agentic-sdlc-kit/contracts` is pinned exactly in agent-memory-kit and in both adapters | A manifest check in CI |

Why `node:sqlite` stays: identity migration opens the old database with SQLite's `immutable` flag, so a dry
run creates no side files. `better-sqlite3` is compiled with `SQLITE_USE_URI=0` and has no option for that
flag. It would also add a native build. Revisit when it gains one, or when Node 27, where `node:sqlite` is
stable, becomes the supported floor.

## Obsolete statements

Any document stating that the kit is the sole owner of shared memory, or that agent-memory-kit is only
an algorithm source, is superseded by this ADR. Those statements should reference ADR-ECO-009 instead.

## Consequences

- ADR-ECO-001's ownership matrix gains `agent-memory-kit` as the owner of durable memory.
- Ecosystem registry ownership agrees with this ADR.
- SMP-005's ownership note references this ADR.
