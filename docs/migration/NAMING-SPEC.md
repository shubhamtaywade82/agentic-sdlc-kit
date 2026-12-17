# MIG-002 — Canonical naming specification (proposed, not ratified)

Canonical identity: Agentic SDLC
Architecture namespace: agentic-sdlc
Contract namespace: agentic-sdlc://
Config namespace: .agentic-sdlc/
Env prefix: AGENTIC_SDLC_
Maintainer org: nemesis-oss (unchanged)

Compatibility rules:
- URI: read both canonical and legacy; emit canonical for new writes; preserve historical IDs/records/fingerprints; no implicit fingerprint recalculation.
- Config: .agentic-sdlc/ first, fallback .nemesis/; canonical wins on conflict with diagnostic; no auto merge/overwrite/migrate/delete; new writes canonical.
- Env: AGENTIC_SDLC_* wins; NEMESIS_* fallback only when canonical absent; empty canonical does not fall back; deterministic suffix mapping.
- APIs: inventory actual exports before documenting aliases; preserve signatures/behavior; no createNemesis/createAgenticSdlc assumption; no API removal under MIG-002.
- Historical IDs: preserve NEM-*/NEMESIS-* task refs, tags, records, Git history, release history, fingerprint inputs.
- Deprecation: no legacy alias removal in this migration; future removal requires separately approved proposal, usage evidence, migration path, versioning approval.

Affected repositories (exact names from MIG-001 inventory):
agentic-sdlc-kit, agent-memory-kit, nexum, ci-agent, ollama-sdk, agentic-mods, agentic-rails-pack, rails-flow-explorer, ruby-agent-skills, node-agent-skills, react-agent-skills, operator-persona-skills, claude-config, local-workbench, contractful-ts, agentic-runtime, toolery-ts, engineering-workflows, npm-release-kit.

Exclusions:
- Package scope migration (@nemesis-oss) out of scope.
- Git history/tag/task-ID/persisted-record rewriting forbidden.

Acceptance criteria:
- URI parsing preserves legacy and canonical.
- Fingerprint stability under namespace change.
- Config precedence and conflict diagnostic.
- Env precedence and empty handling.
- API alias parity (only for verified exports).
- Historical ID preservation.

Compatibility test matrix:
- URI parsing round-trip.
- Config discovery precedence.
- Env resolution.
- API alias signature parity.
- Historical ID preservation.
