# MIG-002 — Canonical naming specification (proposed, not ratified)

Canonical identity: Agentic SDLC
Legacy identity: NEMESIS
Architecture namespace: agentic-sdlc
Legacy architecture namespace: NEMESIS
Contract namespace: agentic-sdlc://
Legacy contract namespace: nemesis://
Config namespace: .agentic-sdlc/
Legacy config namespace: .nemesis/
Env prefix: AGENTIC_SDLC_
Legacy env prefix: NEMESIS_
GitHub owner: shubhamtaywade82 (unchanged)
NPM scopes: `@agentic-sdlc-kit/*`, `@nemesis-oss/*`, `@shubhamtaywade82/*` (unchanged until separate decision)

Compatibility rules:

- URI: read both canonical and legacy; emit canonical for new writes; preserve historical IDs/records/fingerprints; no implicit fingerprint recalculation. Normalization occurs before scheme validation and authorization checks; fingerprint inputs remain unchanged.
- Config: per-scope lookup (repo `.agentic-sdlc/` then repo `.nemesis/`). If only one exists, use it; if both exist with identical effective values, canonical wins with diagnostic; if both exist with differing non-default values or invalid schema (material conflict), fail closed without auto-merge, overwrite, migration, or deletion. New writes emit canonical. Diagnostics report keys/paths only, never values, and emit to stderr/structured logs, not stdout. Note: existing `.ai-kit/` (`ADR-0008`), user config (`~/.config/agentic-sdlc-kit/config.yml`), `~/.agentic-sdlc/projects` (`kit attach`), and `agent-memory-kit` independent paths (`ADR-ECO-009`) are out of scope and unaffected.
- Env: `AGENTIC_SDLC_*` wins; `NEMESIS_*` fallback only when canonical is absent. Empty canonical does not fall back. Deterministic 1:1 suffix mapping: `AGENTIC_SDLC_<SUFFIX>` ↔ `NEMESIS_<SUFFIX>`. Empty legacy counts as absent. `KIT_*` env variables (`KIT_STATE_DIR`, `KIT_HOST`, `KIT_ATTACH_HOME`) are unaffected and out of scope.
- APIs & commands: inventory actual exports before documenting aliases (prerequisite per-repo export checklist to be recorded in `docs/migration/CONTRACT-INVENTORY.md` before MIG-002 ratification). Preserve signatures/behavior and legacy `/nemesis` command aliases; no `createNemesis`/`createAgenticSdlc` assumption; no API removal under MIG-002.
- Historical IDs: preserve `NEM-*`/`NEMESIS-*` task refs, tags, records, Git history, release history, and fingerprint inputs.
- Deprecation: no legacy alias removal in this migration; future removal requires a separately approved proposal, usage evidence, migration path, and versioning approval.

Affected repositories (exact names from MIG-001 inventory):
agentic-sdlc-kit, agent-memory-kit, nexum, ci-agent, ollama-sdk, agentic-mods, agentic-rails-pack, rails-flow-explorer, ruby-agent-skills, node-agent-skills, react-agent-skills, operator-persona-skills, claude-config, local-workbench, contractful-ts, agentic-runtime, toolery-ts, engineering-workflows, npm-release-kit.

Exclusions:

- Package scope migration (`@nemesis-oss/*`, `@agentic-sdlc-kit/*`, `@shubhamtaywade82/*`) out of scope.
- Git history/tag/task-ID/persisted-record rewriting forbidden.

Acceptance criteria:

- URI parsing preserves legacy and canonical (read both, write canonical).
- Fingerprint stability under namespace change (no recalculation).
- Config precedence and material-conflict fail-closed diagnostic (identical effective values resolve canonical with diagnostic; differing non-default values or invalid schema fail closed).
- Env precedence and empty handling (empty canonical suppresses fallback).
- API and `/nemesis` command alias parity (only for verified exports).
- Historical ID preservation (no rewrite).

Compatibility test matrix:

- URI parsing round-trip (read legacy, write canonical, read canonical).
- Config discovery precedence (canonical vs legacy, identical-value diagnostic, material-conflict fail-closed).
- Env resolution (canonical present/absent/empty, legacy fallback).
- API and `/nemesis` command alias signature parity (verified exports only).
- Historical ID preservation (fingerprint unchanged).
- Fingerprint stability across dual-scheme reads/writes.
- Empty canonical env handling.
