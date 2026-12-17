# SMP-003: ADR reconciliation

> **Superseded in part by ADR-ECO-009 (2026-12-16).** Kept as history. Where this document describes the Kit's `packages/memory` as the memory authority, or `agent-memory-kit` as only a source of algorithms, ADR-ECO-009 replaces it: `agent-memory-kit` owns shared durable memory behind `MemoryPort`; the Kit keeps lifecycle state, task journals, evidence and governance records and decides when memory is used; Nexum consumes memory through an adapter. `packages/memory` was never created.

**Date:** 2026-12-08
**Decision record:** `docs/adr/ADR-0031-project-agent-memory-plane.md` (new, Accepted)
**Accepted and amended:** `docs/adr/ADR-0025-engineering-memory-consolidation.md` (status Accepted; items 3 and 5 amended)
**Accepted by the maintainer:** ADR-0026, ADR-0029 and ADR-0030 (2026-12-08). Their content is unchanged except for the status line.

## 1. Approved decisions and where they are recorded

The maintainer approved DR-1 to DR-5 in the form recommended in `SMP-001-baseline-audit.md` §9, option (a) for each. DR-6 to DR-10 are not approved and are not recorded as decided.

| ID   | Approved decision                                                                                          | Recorded in                                | Implemented by                                                                  |
| ---- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------- |
| DR-1 | Node `>=22`. Pinned native SQLite driver after a spike. No `node:sqlite` in production                     | ADR-0031 §10                               | SMP-004 spike. Engines bump. `AGENTS.md` §1. Dependency needs separate approval |
| DR-2 | FTS5 default. Opt-in embeddings fused by RRF. No hosted providers. Keyword search survives without vectors | ADR-0031 §6, §7; ADR-0025 item 5 (amended) | Not built. Port defined in ADR-0031 §5                                          |
| DR-3 | All memory paths via `kitStateRoot()`. One-release read fallback to `.ai-kit`. Canonical writes only       | ADR-0031 §12; ADR-0031 §11                 | D3 fix (not started)                                                            |
| DR-4 | `EngineeringMemoryEntry` canonical. Additive `projectId` via `schemaVersion` 2. No literal `"project"`     | ADR-0031 §3; ADR-0025 item 3 (amended)     | D4 fix (not started). Contract change needs its own commit                      |
| DR-5 | New `packages/memory` importing only `contracts`. `cli` composes. Plugins stay out                         | ADR-0031 §4                                | Package and checker change in the change that creates it                        |

## 2. ADR reconciliation against the code

Status is the status text as it stands after this change. "Finding" states what the code shows. "Action" is what this change did.

| ADR                                       | Status (before → after)                      | Code evidence                                                                                                                                 | Finding                                                                                                                                              | Action                                                                |
| ----------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| 0017 two learning loops                   | Accepted → Accepted                          | `ExperienceCollector` (`core/src/learning/experience-collector.ts`). `record()` has no non-test caller                                        | Slow loop exists. The fast loop has no product producer (audit D6). Status is a decision and is accurate. The implementation gap is open under DR-10 | None. DR-10 stays open                                                |
| 0025 engineering memory consolidation     | Proposed → Accepted (amended by ADR-0031)    | `engineering-store.ts` (validated read and write). `migrate-memory` exists. `kit memory` still reads the legacy file                          | Canonical store and migration are implemented in part. Status was stale. Items 3 (`scopeId`) and 5 (embeddings) conflicted with DR-2 and DR-4        | Status set. Items 3 and 5 amended in the ADR                          |
| 0026 learning events and candidate expiry | Proposed → Accepted (2026-12-08, maintainer) | `learning-events.ts` (strict, bad line is an error). `candidates.ts` (`expiredCandidates`). `kit learning propose` retires expired candidates | Implemented. Status was stale                                                                                                                        | Status set by the maintainer's decision                               |
| 0027 cross-repository knowledge sharing   | Proposed (amended 2026-12-06) → unchanged    | `core/src/knowledge/{export,bundle,namespace-store,gate}.ts`. Transport is not built                                                          | Status text matches the code. SMP-003 needs an amendment only for transport or subscriptions, and this change adds neither                           | None. ADR-0031 §8 cites its eligibility rule unchanged                |
| 0029 MCP integration architecture         | Proposed → Accepted (2026-12-08, maintainer) | `packages/cli/src/application/external-mcp/` (client manager, catalog, effective config)                                                      | The ADR's status line lists what is implemented and what is not. "Not implemented" items stay open and are not accepted as delivered                 | Status set by the maintainer's decision. The status line is unchanged |
| 0030 learned rule graduation              | Proposed → Accepted (2026-12-08, maintainer) | `core/src/learning/graduation.ts`. `DEFAULT_GRADUATION_POLICY.minHoldoutRuns` = 100                                                           | Gate is implemented. Status was stale. The gate is the constraint ADR-0031 §9 preserves                                                              | Status set by the maintainer's decision                               |

## 3. SMP-003 acceptance criteria

Criterion: _Accepted ADR(s) explicitly define storage authority, scopes, ports, provider boundary, semantic-search amendment, cross-repo sharing eligibility, and prohibited behavior. ADR status matches implementation reality._

| Required element           | Where                                                                                               | Met?                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Storage authority          | ADR-0031 §1, §2                                                                                     | Yes                                                                                          |
| Scopes                     | ADR-0031 §3                                                                                         | Yes                                                                                          |
| Ports                      | ADR-0031 §5                                                                                         | Yes                                                                                          |
| Provider boundary          | ADR-0031 §7                                                                                         | Yes                                                                                          |
| Semantic-search amendment  | ADR-0031 §6; ADR-0025 item 5                                                                        | Yes                                                                                          |
| Cross-repo sharing         | ADR-0031 §8, which cites ADR-0027 unchanged                                                         | Yes                                                                                          |
| Prohibited behavior        | ADR-0031 §11                                                                                        | Yes                                                                                          |
| ADR status matches reality | ADR-0025, ADR-0026, ADR-0029 and ADR-0030 now carry the status the maintainer decided on 2026-12-08 | Yes, for the ADRs listed in §2. ADR-0027 is Proposed and matches its own amended status text |

SMP-003 is complete as a decision record. The acceptance criteria are met for the ADRs in §2.

## 4. Not changed by this task

- No code, no `package.json`, no `pnpm-lock.yaml`, and no architecture checker change. DR-5's checker change belongs to the change that creates `packages/memory`.
- No ADR-0027 amendment. It was not required.
- No body text changed in ADR-0026, ADR-0029 or ADR-0030, apart from the status line. The ADR-0029 "Not implemented" items remain open.
- DR-6 to DR-10 remain open.
