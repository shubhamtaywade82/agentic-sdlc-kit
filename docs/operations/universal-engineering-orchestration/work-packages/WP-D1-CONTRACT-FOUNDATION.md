# Work Package: WP-D1-CONTRACT-FOUNDATION

- roadmapStage: D1
- targetGate: contract fixtures, projection concurrency, idempotency, safe unknown handling, repository snapshots, completion invariants
- status: proposed

## Objective

Establish the minimum shared contracts and authority boundaries required for a single read-only explanation scenario (AE-01), without publishing the full conceptual contract model.

## Non-goals

- Full 13-doc contract surface
- Cross-repository execution
- Support declarations beyond Designed

## Required documents

- UNIVERSAL_WORK_CONTRACTS.md (identity, evidence, execution, outcomes, persistence, compatibility)
- UNIVERSAL_WORK_ORCHESTRATION.md (projection, completion)
- GOVERNANCE_AND_AUTONOMY_MODEL.md (action classes, approvals)

## Proposed minimal contracts

- WorkId (string, versioned)
- WorkRequest (id, intent summary, repository scope)
- WorkProjection (id, state, evidence refs)
- EvidenceRecord (id, kind, hash, source)
- Outcome (status enum: passed/failed/inconclusive/not_run/not_applicable)
- RepositorySnapshot (repo, commitSha, dirtyCount)

## Authority

- Universal work lifecycle writer: agentic-sdlc-kit (proposed, subject to D0 audit)
- Local repositories own runtime state only

## Verification

- Contract fixtures (valid/invalid)
- Unknown version/field handling
- Idempotency on repeated projection
- Concurrency safety (single writer)
