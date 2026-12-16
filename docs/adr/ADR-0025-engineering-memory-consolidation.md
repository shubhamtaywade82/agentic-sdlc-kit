# ADR-0025: Consolidate engineering memory into `EngineeringMemoryEntry`

Status: Accepted (2026-12-08), amended by ADR-0031 (items 3 and 5 below); **shared-memory storage and cross-session ownership superseded by [ADR-ECO-009](./ADR-ECO-009-memory-ownership-and-boundaries.md) (2026-12-16)**
Date: 2026-11-28
Related ADRs: ADR-0016, ADR-0017, ADR-0023, ADR-0031, ADR-ECO-009
Related issues: #47 (CLSE graduation), #50 (shared memory)

> **Ownership note (MEM-017, 2026-12-16):** Under [ADR-ECO-009](./ADR-ECO-009-memory-ownership-and-boundaries.md), `agent-memory-kit` is the single authoritative owner of shared, cross-session, and cross-agent memory storage, retrieval, and `AgentMemoryPort`. `agentic-sdlc-kit` retains legacy `MemoryEntry` → `EngineeringMemoryEntry` compatibility reads, task journals, evidence, and CLSE rule graduation (`ADR-0030`), and preserves existing memory data non-destructively during migration. Item 4 below ("Memory is evidence, never an enforceable rule") remains in full effect.

## Context

Two memory models are live:

| Model | File | Used by |
|---|---|---|
| `MemoryEntry` | `packages/contracts/src/learning/memory.ts` | `MemoryStore` (`core/learning/memory-store.ts`), `kit memory`, `kit evolve`, distiller, hypothesis engine |
| `EngineeringMemoryEntry` | `packages/contracts/src/learning/engineering-memory.ts` | No core or CLI consumer yet |

`MemoryEntry` has `domain`, `summary`, `content`, `provenance: string[]`,
`appliedCount` and `successCount`, and types episodic, semantic and
procedural. `EngineeringMemoryEntry` has `level` (adds `meta`), `scope`
(project, organization, global), `scopeId`, `title`, `source` (episode ids
plus derivation), `lastValidatedAt`, `expiresAt` and `tags`. Two models for
one concept invite divergence, and the roadmap's Phase 6 requires one.

## Decision

1. `EngineeringMemoryEntry` is canonical. New writes use it.
2. `MemoryEntry` stays readable through a compatibility loader until the
   migration completes. Existing `state/memory.json` files keep working.
3. Mapping, with the loss stated:
   - `summary` → `title`; `content` → `content`; `confidence` → `confidence`.
   - `domain` → `tags` (`domain:<value>`).
   - `provenance` strings → `tags` (`provenance:<value>`). They are not episode
     ids, so they are not promoted to `source.episodeIds`.
   - `type` → `level` (`episodic`, `semantic`, `procedural` map one to one).
   - `appliedCount` and `successCount` → a new optional `usage` object on
     `EngineeringMemoryEntry`. This is additive, and it is the only schema
     change.
   - `scope` is `project` for every migrated entry. Organization and global
     scopes are not created by migration.
   - *Amended by ADR-0031 (DR-4):* `scopeId` for a migrated entry is the
     persisted `projectId`, never the literal `"project"`. `projectId` is added
     through a `schemaVersion` bump to 2, with a migration. The schema change in
     the first sentence of this item is therefore no longer the only one.
4. Memory is evidence, never an enforceable rule. A memory may produce a
   proposed `EngineeringRule` (T5). Only a reviewed Git change activates it.
5. Retrieval stays deterministic: scope and tag filters first, then full-text
   match. *Amended by ADR-0031 (DR-2):* FTS5 is the default ranking. Embeddings are
   opt-in. They fuse with the FTS ranking and never replace it. Hosted embedding
   providers are prohibited. The original text ruled embeddings out of scope.

## Consequences

- Migration is staged in T5 of the platform plan: the compatibility loader
  first, then a one-way converter, then `MemoryEntry` is deprecated.
- `kit memory` output is unchanged until T5 ships.
- Lossy fields (`provenance` ordering and form) are reported by the migration,
  not silently rewritten.

## Alternatives considered

- **Keep both models**: rejected. Duplicate models diverge, and the roadmap
  forbids a second memory authority.
- **Rewrite stored memory in place on first read**: rejected. A one-way change
  to user data with no rollback is unsafe. The converter writes a new file and
  keeps the original.
- **Promote `provenance` to episode ids**: rejected. The strings are not
  verifiable ids, and treating them as such would fabricate evidence links.
