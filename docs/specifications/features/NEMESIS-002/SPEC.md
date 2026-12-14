# NEMESIS-002: Contracts authority — fingerprint, schemas, ports, CI/state decisions

## Overview

Execute the first W1 rows of NEMESIS-PROGRAM inside the kit under Amendment
A-001: make `@agentic-sdlc-kit/contracts` the single contracts authority
(ENF-03), add the CT-02/CT-06 shared schemas and CT-05 port interfaces, and
record the CD-01 (one CI authority) and CD-03 (state layout) decisions.

## Problem

The canonical diff fingerprint implemented in Phase 1 lives in
`packages/core/src/workflows/evidence-binding.ts`. ENF-03 requires exactly one
fingerprint implementation, importable by every consumer — the contracts
package is that home per ADR-0047. The shared shapes downstream repos need to
exchange (`verification-plan/1`, `run-result/1`, `finding/1`, `approval/1`,
`task-impact-report/1`) and the port interfaces (CT-05) do not exist yet, so
ci-agent, memory-kit and rails-pack would have to declare local copies —
exactly the duplication the program forbids. The CD-01 and CD-03 W0/W1
decision records are also still unwritten.

## Scope

### In Scope

- Port the canonical fingerprint (`computeFingerprint`) and repo-path
  normalization into `packages/contracts`; core imports it (ENF-03, no second
  implementation anywhere).
- Add CT-02/CT-06 zod schemas to contracts: `task-impact-report/1`,
  `verification-plan/1`, `run-result/1`, `finding/1`, `approval/1`.
- Add CT-05 port interfaces to contracts: `ProcessPort`, `ClockPort`,
  `MemoryPort`, `ModelPort`, `CiPort`, `RepositoryIntelligencePort`,
  `OrchestrationPort`, `ProfilePack`.
- Record the CD-01 decision: kit-internal `tools/ci-agent` inventory, unique
  capabilities, and the migration/retirement decision.
- Record the CD-03 state-layout mapping: SPEC §13.1 logical → physical
  (`.ai-kit/project.yml` tracked; runtime state under the state root).

### Out of Scope

- CD-01 execution (deleting/retiring `tools/ci-agent` code) — a separate W1
  row with `dup.ci.test.ts`.
- nemesis-workspace, mods W3 rows, rails-pack, RFE anything.
- Any change to published package identity or versioning.
- Port implementations/adapters in other repos.

## Actors

- Workflow engine (core): imports the fingerprint from contracts.
- Downstream repos (ci-agent, memory-kit, rails-pack): consume the schemas
  and ports from the published contracts package.
- Reviewer: reads the CD-01/CD-03 decision records.

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Canonical diff fingerprint | extend (move) | `packages/core/src/workflows/evidence-binding.ts:63-91` |
| Repo-path normalization | extend (move) | `packages/core/src/workflows/evidence-binding.ts:44-56` |
| Zod schema conventions | reuse | `packages/contracts/src/verification/acceptance-contract.ts:8-27` |
| Contracts barrel/export layout | reuse | `packages/contracts/src/index.ts:11-30` |
| Ollama connectivity canary | reuse | standalone `ci-agent` `packages/ollama-cloud/src/probe.ts:1-30` already covers the kit-internal probe capability |
| Kit state-root resolution (CD-03 mapping subject) | reuse | `packages/core/src/workflows/state-root.ts:21-49` |

## Functional Requirements

- FR-001: `computeFingerprint(paths, hashes)` in contracts implements SPEC
  §9.4 exactly: repo-relative POSIX paths, `path:sha256` lines, `DELETED`
  marker, lexicographic sort, `\n` join, `sha256:<hex>` result.
- FR-002: `packages/core` no longer defines the serialization; it imports the
  contracts implementation and produces identical digests.
- FR-003: The five CT-02/CT-06 schemas parse valid payloads and reject
  invalid ones, carrying `schemaVersion` literals.
- FR-004: The eight CT-05 port interfaces exist as exported types and accept
  structurally compatible implementations.
- FR-005: The CD-01 decision record inventories `tools/ci-agent`,
  identifies unique capabilities, and states the retirement path.
- FR-006: The CD-03 record publishes the logical→physical state mapping and
  matches `state-root.ts` resolution.

## Non-Functional Requirements

- NFR-001: `packages/contracts` still imports nothing from sibling packages
  (architecture invariant).
- NFR-002: All existing core tests stay green (fingerprint behavior is
  preserved, not changed).
- NFR-003: New files stay within repo code standards (≤300 lines).

## Acceptance Criteria

- ACC-001: `fingerprint.canonical.test.ts` proves order-independence, the
  DELETED marker, and the exact §9.4 digest; core's
  `evidence.staleness.test.ts` stays green after the rewire.
- ACC-002: `contracts.schemas.test.ts` proves each CT-02/CT-06 schema
  accepts a valid payload and rejects an invalid one.
- ACC-003: `ports.test.ts` proves each CT-05 interface accepts a structural
  implementation.
- ACC-004: `control-plane-program.test.ts` proves the CD-01 record (ADR-0048)
  names the inventory, unique capabilities, and the retirement decision, and
  the CD-03 record publishes the mapping table.

## Edge Cases

- An empty path list hashes to `sha256:<sha256("")>` — deterministic, not an
  error.
- A `hashes` entry equal to the literal `DELETED` marker means the file is
  gone; it is never treated as a digest.
- Mismatched `paths`/`hashes` lengths throw a contract error, never a silent
  truncate.
- Legacy evidence records keep loading (fingerprint format unchanged).

## Dependencies

- `packages/contracts` (zod only).
- `packages/core` evidence-binding (rewire target).
- The merged Phase 1 work (fingerprint exists to move).

## Risks

- RISK-001 (low): Moving the fingerprint could break core imports; the
  re-export keeps call sites stable.
- RISK-002 (low): Schema shapes are new contracts; they are additive and
  versioned `schemaVersion: 1`.

## Open Questions

- Q-001: None — ADR-0047/Amendment A-001 fixed the contracts authority.
