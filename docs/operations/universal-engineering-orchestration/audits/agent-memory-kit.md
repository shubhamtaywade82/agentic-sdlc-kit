# Audit: `agent-memory-kit`

- Snapshot date: 2026-12-21
- Status: **file level, per gate D0-2026-12-23; branch traces not counted** (memory provider boundary). This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Memory provider; retrieval, provenance and review. Confirmed as the intended role; not consumable today. Authority boundaries inspected at file level: it must not own work lifecycle, policy approval, evidence acceptance or completion authority.
- Path: `/home/nemesis/projects/nemesis-workspace/developer-integrations/agent-memory-kit`
- Revision control: Git repository
- Branch: `docs/mem-018-security-matrix`
- Commit: `a62b562` (unchanged; repository not re-pulled)
- Last commit date: 2026-12-20
- Dirty working-tree entries: 3
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): present, not committed
- Agent instruction pointer: AGENTS.md (UEO section added during the pointer work)

## What this repository is

A local-first TypeScript memory engine for coding agents. It converts tool activity into compact engineering observations, persists them across sessions in SQLite, and retrieves history progressively. It exposes a stdio JSON-RPC MCP server and has adapters for Claude Code, Cursor, Antigravity and OpenCode.

## UEO-relevant inspection (read only)

- The repository has no UEO-related code beyond the integration pointer. No reference to universal engineering orchestration, work packages, acceptance scenarios or roadmap stages appears in its source.
- It has its own durable store (one SQLite database, indexed by project and session) and its own retrieval path (SQLite FTS5, optional Ollama embeddings, hybrid ranking). Three separate durable stores exist across the ecosystem: this one, the Kit's and Nexum's.
- It has never been released (version 0.1.0, no tags). No repository consumes it, and the Phase 0 audit records three open blockers on its review storage (GAP-014).
- The memory port contract that the UEO design assumes (`MemoryPort`) is not integrated with it (TK-16, TK-17, TK-18 in the Phase 0 roadmap).

## Proposed role, confirmed or rejected

- Memory provider; retrieval, provenance and review: confirmed as the intended role.
- Universal work lifecycle, policy approval, evidence acceptance or completion authority: rejected. It must not own any of these.
- Consumable today: no. It has no release and no consumer. The UEO integration should wait for a release and for the memory port contract.

## Limits of this record

- The review storage blockers and the production SQLite driver decision (D6) were not re-read in this pass. The Phase 0 audit is the source for them.
- No acceptance evidence exists.
- The active pull requests were not reviewed for code content.

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` sections E and C4.
- Migration map: `ECOSYSTEM_MIGRATION_MAP.md` and `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md`.
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md` (file-level section, 2026-12-22; branch traces not counted).
