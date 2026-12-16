# ADR-ECO-009: Agent memory ownership

Status: accepted (MEM-017, 2026-12-16)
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

## Obsolete statements

Any document stating that the kit is the sole owner of shared memory, or that agent-memory-kit is only
an algorithm source, is superseded by this ADR. Those statements should reference ADR-ECO-009 instead.

## Consequences

- ADR-ECO-001's ownership matrix gains `agent-memory-kit` as the owner of durable memory.
- Ecosystem registry ownership agrees with this ADR.
- SMP-005's ownership note references this ADR.
