# Audit: `agent-memory-kit`

- Snapshot date: 2026-12-24
- Status: **Audited (memory provider boundary)**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Memory provider; retrieval, provenance and review. Confirmed as the intended role; not consumable today. Authority boundaries audited: it must not own work lifecycle, policy approval, evidence acceptance or completion authority.
- Path: `/home/nemesis/projects/nemesis-workspace/developer-integrations/agent-memory-kit`
- Revision control: Git repository
- Default branch: `main`
- Origin/main head: `d2f71e7` (`d2f71e70b9ac064630d42d95ef3d5a4a2b4f45a9`), 2026-12-23T21:19:09+05:30, PR #25
- Local branch: `docs/mem-018-security-matrix` at `a62b562` (dirty; preserved, not reset)
- Dirty working-tree entries: 3 (untracked `.amk-project.json`, `.worktrees/`, release tarball)
- Latest tag observed: none (version `0.1.0`)
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): present locally at `a62b562`, not committed; absent on origin/main
- Agent instruction pointer: `AGENTS.md` present

## What this repository is

A local-first TypeScript memory engine for coding agents. It converts tool activity into compact engineering observations, persists them across sessions in SQLite, and retrieves history progressively. It exposes a stdio JSON-RPC MCP server and has adapters for Claude Code, Cursor, Antigravity and OpenCode.

## UEO-relevant inspection (read only)

- The repository has no UEO-related code beyond the integration pointer. No reference to universal engineering orchestration, work packages, acceptance scenarios or roadmap stages appears in its source.
- It has its own durable store (one SQLite database, indexed by project and session) and its own retrieval path (SQLite FTS5, optional Ollama embeddings, hybrid ranking). Three separate durable stores exist across the ecosystem: this one, the Kit's and Nexum's.
- It has never been released (version 0.1.0, no tags). No repository consumes it today.
- Contract evidence: `package.json` pins `@agentic-sdlc-kit/contracts` `2.15.0`; `src/adapters/memory-port.ts` implements the Kit `MemoryPort` as `AgentMemoryPort`; `test/memory-port.test.ts` and `test/mem-018-conformance.test.ts` verify contract compatibility. `docs/INTEGRATION.md` states the integration is not built; ADR-ECO-009 requires MEM-018 and MEM-019 to pass first.
- Security state (`docs/SECURITY_EVIDENCE_MATRIX.md`): MEM-018 implemented (R4); MEM-019 partial (F16 retains `node:sqlite` under Node >= 22.16.0, loopback-only providers, persisted projectId); host `.mcp.json` trust boundary open; no encryption at rest or auth; legacy backups may retain unredacted rows; retention/export CLI absent.
- CI at `d2f71e7`: Ubuntu and Windows Node 22.16/24; typecheck, unused-check lint, tests (`AMK_REQUIRE_FOREIGN_OWNER=1`), `npm pack --dry-run`.

## Proposed role, confirmed or rejected

- Memory provider; retrieval, provenance and review: confirmed as the intended role.
- Universal work lifecycle, policy approval, evidence acceptance or completion authority: rejected. It must not own any of these.
- Consumable today: no. It has no release and no consumer. The UEO integration treats it as an optional knowledge provider with a controlled `MemoryPort` double in D5; live support requires D6 evidence and trust-boundary work outside AMK.

## Limits of this record

- The review storage blockers and the production SQLite driver decision (D6) were not re-read in this pass beyond the security matrix summary. The Phase 0 audit is the source for them.
- No acceptance evidence exists.
- The active pull requests were not reviewed for code content.

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` sections E and C4.
- Migration map: `ECOSYSTEM_MIGRATION_MAP.md` and `CROSS_REPOSITORY_INTEGRATION_ARCHITECTURE.md`.
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md` (file-level section, 2026-12-22; branch traces not counted).
- Registry: `ecosystem/registry.json` (`agent-memory-kit`), observed head `d2f71e7`.
