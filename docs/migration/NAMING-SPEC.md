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
Maintainer org: nemesis-oss (unchanged)

Compatibility rules:
- URI: read both canonical and legacy; emit canonical for new writes; preserve historical IDs/records/fingerprints; no implicit fingerprint recalculation. Normalization occurs before scheme validation and authorization checks; fingerprint inputs remain unchanged.
- Config: per-scope lookup: repo .agentic-sdlc/ then repo .nemesis/. Canonical wins on conflict with diagnostic. No auto merge/overwrite/migrate/delete. New writes canonical. Diagnostics report keys/paths only, never values; emit to stderr/structured logs, not stdout.
- Env: AGENTIC_SDLC_* wins; NEMESIS_* fallback only when canonical is absent. Empty canonical does not fall back. Deterministic 1:1 suffix mapping: AGENTIC_SDLC_<SUFFIX> ↔ NEMESIS_<SUFFIX>. Empty legacy counts as absent.
- APIs: inventory actual exports before documenting aliases (per-repo checklist in MIG-001 companion). Preserve signatures/behavior; no createNemesis/createAgenticSdlc assumption; no API removal under MIG-002.
- Historical IDs: preserve NEM-*/NEMESIS-* task refs, tags, records, Git history, release history, fingerprint inputs.
- Deprecation: no legacy alias removal in this migration; future removal requires separately approved proposal, usage evidence, migration path, versioning approval.

Affected repositories (exact names from MIG-001 inventory):
agentic-sdlc-kit, agent-memory-kit, nexum, ci-agent, ollama-sdk, agentic-mods, agentic-rails-pack, rails-flow-explorer, ruby-agent-skills, node-agent-skills, react-agent-skills, operator-persona-skills, claude-config, local-workbench, contractful-ts, agentic-runtime, toolery-ts, engineering-workflows, npm-release-kit.

Exclusions:
- Package scope migration (@nemesis-oss) out of scope.
- Git history/tag/task-ID/persisted-record rewriting forbidden.

Acceptance criteria:
- URI parsing preserves legacy and canonical (read both, write canonical).
- Fingerprint stability under namespace change (no recalculation).
- Config precedence and conflict diagnostic (canonical wins, fail-closed on material conflict).
- Env precedence and empty handling (empty canonical suppresses fallback).
- API alias parity (only for verified exports).
- Historical ID preservation (no rewrite).

Compatibility test matrix:
- URI parsing round-trip (read legacy, write canonical, read canonical).
- Config discovery precedence (canonical vs legacy, conflict diagnostic).
- Env resolution (canonical present/absent/empty, legacy fallback).
- API alias signature parity (verified exports only).
- Historical ID preservation (fingerprint unchanged).
- Fingerprint stability across dual-scheme reads/writes.
- Empty canonical env handling.
