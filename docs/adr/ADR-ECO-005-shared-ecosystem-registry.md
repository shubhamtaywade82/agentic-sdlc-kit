# ADR-ECO-005: Shared machine-readable ecosystem registry

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

Repository inventory currently lives in scattered places: a hard-coded 15-repository array in `engineering-workflows/.github/workflows/repository-audit.yml`, prose lists in planning documents, and implicit knowledge. The audit scope has already drifted from reality (22 evidence-linked repositories exist; `local-workbench`, `pine-ts` and `ollama-client` were missing; `zai-ci-bridge` was unclassified).

## Decision

Maintain **one machine-readable ecosystem registry** as the source for inventory, ownership metadata and audit scope: `ecosystem/registry.json` in this repository, with its contract expressed in `ecosystem/registry.schema.json` and validated in CI by `scripts/validate-ecosystem-registry.ts` (wired into `test:tooling` and `verify`).

The registry stores **references and policy, not derivable facts**: package versions, engines and tarball contents are read from each repository's own manifest or release metadata. Each record carries: name, role, ownership, repository slug, distributions, consumers, dependencies (with integration status), release authority (and its status), adoption status, audit inclusion, visibility, archived state, evidence links and confidence.

Design rules:

- `inventoryEvidence` states scan date, coverage and confidence honestly; a repository is never marked audited beyond its actual evidence.
- Adjacent repositories (`zai-ci-bridge`) are recorded with `integrationStatus: unverified` and are not treated as dependencies until evidence exists.
- Ruby/TypeScript runtime rows are deliberately distinct: `agent-runtime` depends on `ollama-client`; `agentic-runtime` is the separate TypeScript runtime related to `ollama-sdk`.
- Shared platform capabilities carry a unique `capability` field (one capability, one canonical owner); per-repository roles such as domain SDKs and skill packs omit it.
- Adoption status vocabulary: `adopted`, `dogfood`, `partially-adopted`, `not-adopted`, `blocked`, `archived`, `not-applicable`. Nothing is marked `adopted` solely because it appears in a plan document.

## Consumers of the registry

- `engineering-workflows/.github/workflows/repository-audit.yml` derives its audit scope from the registry (ECO-003) and reports coverage/confidence.
- `docs/guides/` component documentation and the ownership matrix are generated/maintained against it.
- Cross-repository sync checks (`ecosystem-sync.yml`) verify registered repositories are reachable and integration pins are immutable.

## Consequences

- Adding a repository to the ecosystem means editing one file, and every audit and doc surface follows.
- The registry itself is validated on every PR; a broken registry cannot merge.
- The registry format is JSON (not YAML) so this repository can validate it with zero extra dependencies; the JSON Schema ships for external tooling.
