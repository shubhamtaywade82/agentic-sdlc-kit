# Install Agentic Mods and skill packs

Claude Code marketplace plugins and stack skills, installed independently, versioned and synchronized.

## Mods (Claude Code)

`agentic-mods` owns the marketplace, mod registry, presets and Claude-specific UX (ADR-ECO-003). Install a preset from its repository/registry; the vendored Kit plugins inside it are synchronized artifacts pinned by `plugins/PROVENANCE.json` — a CI check fails the release on any source/vendored mismatch, and updates are always reviewable (never silently pulled from `main`).

Removal: a clean project can install one preset and remove it without altering unrelated host configuration (acceptance criterion for the marketplace boundary).

## Skill packs

| Pack | Stacks |
|---|---|
| `node-agent-skills` | Node/TypeScript |
| `ruby-agent-skills` | Ruby/Rails |
| `react-agent-skills` | React |
| `operator-persona-skills` | cross-cutting personas |

```bash
kit skills                                   # discover
kit skills recommend --stack node-typescript --stage tdd
```

Installs are **commit-pinned** and recorded in `.ai-kit/skills-manifest.json` (plan E3): an unreviewed moving `main` snapshot is never the default install. Upgrade and rollback are supported through the manifest's pin changes.

## Provenance and compatibility

- Kit/Mods compatibility is provenance-checked: the exact Kit commit is recorded and verified in CI.
- Each pack documents supported stacks and Kit protocol versions; validate a pack's manifest before relying on it (MOD-003 standardization is in progress).

## Status

- **Verified:** `kit skills` install with commit records; `agentic-mods` vendored-plugin provenance pin (`PROVENANCE.json`).
- **Proposed:** the automated vendored-sync CI gate on `agentic-mods` (MOD-002, in review) and standardized pack manifests (MOD-003).
