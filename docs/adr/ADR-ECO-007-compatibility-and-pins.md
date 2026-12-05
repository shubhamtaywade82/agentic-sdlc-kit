# ADR-ECO-007: Compatibility policy and immutable pins

Status: accepted (ecosystem baseline, 2026-12-05)

## Context

The ecosystem spans the Kit, the CI Agent Action/CLI, mods, skill packs, runtimes, SDKs, reusable workflows and the release kit. Version drift between them causes runtime protocol breaks: a mod vendored against an old Kit contract, a workflow reference floating on a major tag, an SDK dependency pinned to an unpublished snapshot.

## Decision

- Record **tested compatibility** in a machine-readable matrix maintained alongside the ecosystem registry; at minimum: Kit ↔ agentic-mods bridge and vendored plugins, Kit ↔ CI Agent Action, CI Agent ↔ ollama-sdk, `agentic-runtime` ↔ ollama-sdk, `agent-runtime` ↔ ollama-client, nexum ↔ Kit protocol, TypeScript SDK consumers ↔ npm-release-kit, Ruby gem consumers ↔ the Ruby CI/release contract, local-workbench ↔ the Next.js/Bun profile.
- **Pin integrations to reviewed immutable versions**: full commit SHAs or reviewed release tags. Major tags are convenience aliases, never the security pin.
- Kit commit SHAs recorded in `agentic-mods/plugins/PROVENANCE.json` are validated automatically in CI; plugin source and vendored artifacts must match or the release blocks.
- Skill pack installs are commit-pinned in `.ai-kit/skills-manifest.json`; an unreviewed moving `main` snapshot is never the default install.
- Cross-repository sync checks (`ecosystem-sync.yml` in this repository) verify: workflow references pinned to immutable revisions, Action references immutable, registry entries reachable, and the Mods provenance commit present in Kit history.
- A change to a shared contract must identify direct and transitive consumers **from the registry** and state affected consumers, compatibility tests run, downstream migrations needed, and whether the change is additive, deprecated or breaking (plan J4).

## Consequences

- Before any upgrade, the supported combinations can be checked rather than guessed.
- Stale pins surface as drift in the scheduled audit and the ecosystem sync workflow instead of as runtime failures.
- One-version discipline: extend contracts compatibly rather than maintaining parallel incompatible versions indefinitely.
