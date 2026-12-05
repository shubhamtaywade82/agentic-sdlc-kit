# ADR-ECO-003: Kit / Agentic Mods boundary

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

The Kit contains an Agentic Mods marketplace scaffold (`mods/`, `plugins/`, `presets/`, `marketplace/`, and `tooling/generate-marketplace`), while `agentic-mods` is already a standalone Claude Code plugin marketplace with 47 mods, presets, a registry, and validation/test tooling. Two marketplace sources of truth compete: consumers cannot tell which registry is authoritative or where a mod update comes from.

## Decision

- `agentic-sdlc-kit` remains the authority for **portable lifecycle and policy logic**: lifecycle state, task contracts, TDD transitions, verification, evidence.
- `agentic-mods` remains the authority for the **Claude Code marketplace**: the mod registry, presets, Claude-specific UI and mod lifecycle hooks.
- **Only the bridge package in `agentic-mods` may coordinate Kit APIs.** Individual mods must not import Kit internals directly.
- Kit marketplace scaffolding is **deprecated as an authority**: it is removed, delegated to the standalone marketplace, or reduced to a compatibility-only installer. The Kit must not maintain two registries or two versions of the same workflow mod.
- Kit-specific standalone plugins remain in the Kit only where the Kit owns their source; vendored copies in `agentic-mods` are generated/synchronized artifacts pinned by `plugins/PROVENANCE.json` (plan E2/P7-1).
- The Kit's `marketplace:generate` / `marketplace:validate` tooling is retained **only as a migration source** until MOD-001 removes the duplicate ownership; after that, `agentic-mods` is the single marketplace generator.

## Migration mechanics

1. `agentic-mods/plugins/PROVENANCE.json` records the exact Kit source commit, per-plugin source paths and the sync checker (`.github/workflows/vendored-sync.yml`) detects source/vendored drift in CI.
2. Vendored plugin updates are always reviewable; never silently pulled from `main` during a release.
3. The Mods release publishes only after provenance validation passes.
4. The Kit removes its marketplace scaffold in the same coordinated change that marks `agentic-mods` as the marketplace authority in `ecosystem/registry.json`.

## Consequences

- One authoritative mod registry and one workflow-mod UX.
- The Kit's Claude-specific surface shrinks to host-integration instructions; portable lifecycle logic stays runtime-independent.
- Consumers install mods from `agentic-mods` and get lifecycle governance from the Kit; neither needs the other to function.
