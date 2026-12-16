# ADR-ECO-001: Canonical repository ownership

Status: accepted (ecosystem baseline, 2026-12-05; memory ownership amended by ADR-ECO-009 on 2026-12-16)

## Context

The repositories under `shubhamtaywade82` grew capability-by-capability: the Agentic SDLC Kit, a standalone CI agent, an overlapping Kit-local CI agent, a Claude Code mods marketplace (both standalone and scaffolded inside the Kit), reusable workflows, and a dedicated npm release kit. Several capabilities currently have two plausible homes, which makes ownership, support and security boundaries ambiguous for consumers.

## Decision

Adopt the canonical ownership matrix from the ecosystem reusability plan (§3.2):

- `agentic-sdlc-kit` — lifecycle state, task journals, evidence, governance records, lifecycle contracts, project profiles, feature/fix workflows, TDD state, policy evaluation, deterministic verification, CLI and the Kit MCP server.
- `agent-memory-kit` — persistent shared cross-session and cross-agent memory, observations, learnings, retrieval, memory storage and adapters (`AgentMemoryPort`), per [ADR-ECO-009](./ADR-ECO-009-memory-ownership-and-boundaries.md).
- `agentic-mods` — the Claude Code marketplace, mod registry, presets, Claude-specific UX, mod authoring/distribution and compatibility tests.
- `ci-agent` — PR review, CI diagnosis, bounded autofix proposals, improvement scans, the policy manifest, audit records, the GitHub Action and the CI Agent CLI.
- `engineering-workflows` — generic reusable Node/Ruby CI and security workflows and the repository governance audit.
- `npm-release-kit` — npm release validation, tarball checks, publication workflow and caller templates.
- `ollama-sdk` / `ollama-client` — the TypeScript and Ruby Ollama clients respectively.
- `agentic-runtime` / `agent-runtime` — the TypeScript and Ruby agent runtimes respectively.
- `nexum` — the agent harness, runtime state, execution checkpoints and runtime recovery; it must not duplicate Kit-owned lifecycle authority for Kit-bound missions, and consumes shared memory only via versioned `AgentMemoryPort` / `MemoryPort` contracts (ADR-ECO-009).
- Domain SDKs and gems — their respective repositories.
- Skill packs — their respective repositories.

Rule: **one capability → one authoritative implementation → one supported distribution path → many consumers.** A consumer uses a published package, GitHub Action, reusable workflow, CLI, skill pack or marketplace; it must not copy another repository's private source paths or reimplement a capability.

## Consequences

- Every repository has a defined role, public interfaces and release authority, recorded in `ecosystem/registry.json` (ADR-ECO-005).
- The two CI-agent implementations, the two marketplace scaffolds, the two npm publication implementations, and shared-memory ownership across Kit, Nexum and `agent-memory-kit` are resolved by ADR-ECO-002, ADR-ECO-003, ADR-ECO-004 and ADR-ECO-009 respectively.
- Project-specific code depends on published APIs, CLI commands, Actions or documented protocols — never on another repository's private source paths.
- Optional components remain optional: using the Kit CLI does not require the Claude marketplace, an agent runtime or model credentials.
