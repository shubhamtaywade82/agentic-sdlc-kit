# Ecosystem registry

The machine-readable registry of the agentic SDLC ecosystem lives in [`ecosystem/registry.json`](../../ecosystem/registry.json) with its contract in [`ecosystem/registry.schema.json`](../../ecosystem/registry.schema.json). It is the single source for repository inventory, ownership metadata and governance-audit scope (ADR-ECO-005). `engineering-workflows/.github/workflows/repository-audit.yml` derives its audit scope from it, and `docs/guides/` component documentation is maintained against it.

## Canonical ownership matrix

| Capability | Canonical owner |
|---|---|
| Lifecycle state, task journals, evidence, governance records, contracts, project profiles, feature/fix workflows, TDD state, policy evaluation, deterministic verification, CLI and Kit MCP server | `agentic-sdlc-kit` |
| Persistent shared memory, observations, learnings, retrieval, memory storage and adapters (`AgentMemoryPort`) | `agent-memory-kit` |
| Claude Code marketplace, mod registry, presets, Claude-specific UX, mod authoring/distribution and compatibility tests | `agentic-mods` |
| PR review, CI diagnosis, bounded autofix proposals, improvement scans, policy manifest, audit records, GitHub Action and CI Agent CLI | `ci-agent` |
| Generic reusable Node/Ruby CI and security workflows; repository governance audit workflow | `engineering-workflows` |
| npm release validation, npm tarball checks, npm publication workflow, npm caller templates | `npm-release-kit` |
| TypeScript Ollama transport/client SDK | `ollama-sdk` |
| Ruby Ollama client | `ollama-client` |
| TypeScript agent runtime | `agentic-runtime` |
| Ruby agent runtime | `agent-runtime` |
| Agent harness, runtime state, execution checkpoints, runtime recovery and autonomous engineering orchestration | `nexum` |
| Domain SDKs and gems | Their respective SDK/gem repositories |
| Stack-specific skills and cross-cutting personas | Their respective skill-pack repositories |

Boundary rules are in ADR-ECO-001; the Kit/Mods boundary specifically is ADR-ECO-003; shared-memory ownership across `agent-memory-kit`, `agentic-sdlc-kit` and `nexum` is ADR-ECO-009.

## What the registry records — and what it deliberately does not

Each record carries: `name`, `role`, optional `capability` (shared platform capabilities; unique per canonical owner), `ownership`, `repository` slug, `distributions`, `consumers`, `dependencies` (with per-dependency `integrationStatus`), `releaseAuthority` (+ status), `adoptionStatus`, `audit` inclusion, `visibility`, `archived`, `integrationStatus`, evidence links and `confidence`.

The registry **does not copy facts that can be derived** from a repository's own manifest or release metadata: package versions, engines, tarball contents. Store references and policy; derive facts wherever possible.

`inventoryEvidence` states the scan date, the honest coverage statement (22 evidence-linked public repositories of the account's 197 public repositories; no private repositories inspected), the evidence source and the confidence level. A repository is never marked more audited than its evidence warrants: `confidence: low` records were checked at README/manifest level only.

## Adoption status vocabulary

`adopted` · `dogfood` · `partially-adopted` · `not-adopted` · `blocked` · `archived` · `not-applicable`

Nothing is marked `adopted` solely because it appears in a plan document. `engineering-workflows` is `not-adopted` until a real caller runs it; `zai-ci-bridge` is adjacent with `integrationStatus: unverified` and is not treated as a dependency of anything until evidence exists.

## Runtime relationship corrections (ECO-004)

- `agent-runtime` (Ruby) depends on `ollama-client` (Ruby).
- `agentic-runtime` (TypeScript) is a separate runtime related to `ollama-sdk`.
- The TypeScript and Ruby Ollama clients are separate products with separate release assumptions.

## Validation

```bash
pnpm run registry:validate      # tsx scripts/validate-ecosystem-registry.ts
pnpm run test:tooling           # includes scripts/validate-ecosystem-registry.test.ts
```

The validator enforces the schema plus semantic rules the JSON Schema cannot express: unique names/slugs, registered cross-references, one canonical owner per shared capability, evidence links on audited repositories, and no adjacent repository claiming verified integration. It runs in CI as part of `verify`.

## Synchronization

`.github/workflows/ecosystem-sync.yml` (read-only) verifies on schedule and on registry changes that: every registered repository is reachable, workflow/action references in the registry records' homes are pinned to immutable revisions, and the Mods vendored-plugin provenance commit exists in Kit history. Drift appears in the scheduled governance audit from `engineering-workflows`.
