# Shared Memory Platform — Implementation Ledger (PROGRESS)

Ledger for the Shared Memory Platform (SMP) implementation, per `AGENT_EXECUTION_PROMPT.md`. Statuses: `not-started`, `in-progress`, `blocked`, `done`, `waived`. Do not fabricate progress; every `done` entry must cite evidence.

## Baseline

- Repository: `shubhamtaywade82/agentic-sdlc-kit`
- Baseline commit (default branch `main`): `77db5617d89bf6b1748738be92661166a5c77812`
- Baseline audit executed: 2026-12-08 (read-only, no code changed)
- Verification environment: Linux sandbox, Node `v24.23.0`, pnpm `12.21.0` (installed via `npm install -g pnpm@12.21.0` to match `packageManager`; pnpm is not preinstalled in that environment)
- Spec bundle location: `docs/implementation/shared-memory/` (this directory)

## Task status

| Task | Title | Status | Evidence / notes |
|---|---|---|---|
| SMP-001 | Fresh baseline audit | done | `SMP-001-baseline-audit.md` (full inventory, ADR summaries, verification log below); no code changed |
| SMP-002 | Build the upstream parity inventory | not-started | requires fresh review of `thedotmack/claude-mem` |
| SMP-003 | Architecture and ADR reconciliation | not-started | maintainer decisions requested in audit §11 |
| SMP-004 | Package boundary and dependency decision | not-started | — |
| SMP-005 | Existing prototype disposition | not-started | standalone `agent-memory-kit` v0.1.0 prototype exists as reference |
| SMP-006 – SMP-075 | (all remaining tasks) | not-started | full graph in `tasks.json` |

## Verification log (SMP-001, run 2026-12-08 in a fresh clone of main @ 77db5617)

| Command | Exit code | Result |
|---|---|---|
| `pnpm install --frozen-lockfile` | 0 | 27 workspace projects; lockfile passes supply-chain policies |
| `pnpm run check:architecture` | 0 | all invariants hold |
| `pnpm run build` | 0 | all packages/plugins/mods built |
| `pnpm run test` | 0 | 2,356 passed / 4 skipped / 0 failed (vitest across packages; `mods/*` passWithNoTests) |
| `pnpm run milestones:check` | 0 | milestone table OK (28 milestones) |
| `pnpm run typecheck` | 0 | clean |
| `pnpm run lint` | 0 | clean |
| `pnpm run test:tooling` | 0 | 97/97 (node --test) |
| `node packages/cli/dist/index.js --version` | 0 | `1.18.0` |

Note: every component of `pnpm run verify` was run individually; the aggregate command itself was not run as a single invocation.

## Key findings carried into SMP-002 / SMP-003 (from the audit)

1. Two parallel memory stacks are live: legacy `MemoryEntry`/`memory.json` (default `kit memory` view) vs canonical `EngineeringMemoryEntry` (`kit memory --engineering`; ADR-0025 still **Proposed**).
2. `ExperienceEpisode` is a schema with no producers or consumers; run-observer (`plugins/run-observer`) is in-memory only (10,000 events/run, 100 runs, nothing durable); `kit runs` does not exist.
3. Graduation is fail-closed: `minHoldoutRuns` = 100 per side and no such suite exists (fix-corpus ~12 tasks; issue #46) → nothing can currently graduate, so nothing is exportable via `kit knowledge export`.
4. Cross-repo sharing has no transport: local bundles + digests only (ADR-0027 defers remote store/sync/subscriptions).
5. Architecture allow-list (`scripts/check-architecture.ts`) covers `packages/*` + 4 plugins but not `@agentic-mods/*` or `mods/*`.
6. `KIT_STATE_DIR` migration incomplete: `memory-store.ts`, `experience-collector.ts`, `snapshot-store.ts`, `application/persistence.ts`, `skills-install.ts` hardcode `.ai-kit`; external-MCP recorder/ledger-lock use CWD-relative paths.
7. MCP: SDK v2 pinned (`@modelcontextprotocol/client`/`server` 2.4.0), one tool registry, `AGENT_TOOL_NAMES` = 23 tools; memory tools must extend this registry (no second server).
8. `docs/implementation/` did not exist on `main` before this branch.

## Risks / open decisions

- See "Open questions for the maintainer" in `SMP-001-baseline-audit.md` §11 (ADR-0025 acceptance, LearningEvent vs ExperienceEpisode substrate, namespace store adoption, benchmark suite sizing, `kitStateRoot` prerequisites, run-observer durability scope, SMP boundary shape, agy/gemini directory sharing).

## Next

1. SMP-002 — upstream parity inventory (fresh `thedotmack/claude-mem` review; record version/date).
2. SMP-003 — architecture/ADR reconciliation (blocked on maintainer answers to §11 where applicable).
