# ADR-ECO-001: Canonical repository ownership

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

The repositories under `shubhamtaywade82` grew capability-by-capability: the Agentic SDLC Kit, a standalone CI agent, an overlapping Kit-local CI agent, a Claude Code mods marketplace (both standalone and scaffolded inside the Kit), reusable workflows, and a dedicated npm release kit. Several capabilities currently have two plausible homes, which makes ownership, support and security boundaries ambiguous for consumers.

## Decision

Adopt the canonical ownership matrix from the ecosystem reusability plan (§3.2):

- `agentic-sdlc-kit` — lifecycle contracts, project profiles, feature/fix workflows, TDD state, evidence, policy evaluation, deterministic verification, CLI and the Kit MCP server.
- `agentic-mods` — the Claude Code marketplace, mod registry, presets, Claude-specific UX, mod authoring/distribution and compatibility tests.
- `ci-agent` — PR review, CI diagnosis, bounded autofix proposals, improvement scans, the policy manifest, audit records, the GitHub Action and the CI Agent CLI.
- `engineering-workflows` — generic reusable Node/Ruby CI and security workflows and the repository governance audit.
- `npm-release-kit` — npm release validation, tarball checks, publication workflow and caller templates.
- `ollama-sdk` / `ollama-client` — the TypeScript and Ruby Ollama clients respectively.
- `agentic-runtime` / `agent-runtime` — the TypeScript and Ruby agent runtimes respectively.
- `nexum` — the agent harness; it must not duplicate Kit-owned lifecycle authority for Kit-bound missions.
- `agent-memory-kit` — durable shared memory persistence and retrieval (MemoryPort). Sole authority for shared memory (ADR-ECO-009).
- Domain SDKs and gems — their respective repositories.
- Skill packs — their respective repositories.

Rule: **one capability → one authoritative implementation → one supported distribution path → many consumers.** A consumer uses a published package, GitHub Action, reusable workflow, CLI, skill pack or marketplace; it must not copy another repository's private source paths or reimplement a capability.

## Consequences

- Every repository has a defined role, public interfaces and release authority, recorded in `ecosystem/registry.json` (ADR-ECO-005).
- The two CI-agent implementations, the two marketplace scaffolds and the two npm publication implementations are resolved by ADR-ECO-002, ADR-ECO-003 and ADR-ECO-004 respectively.
- Project-specific code depends on published APIs, CLI commands, Actions or documented protocols — never on another repository's private source paths.
- Optional components remain optional: using the Kit CLI does not require the Claude marketplace, an agent runtime or model credentials.
