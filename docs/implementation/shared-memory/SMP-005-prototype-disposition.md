# SMP-005 — Existing prototype disposition

**Status:** superseded in part by [ADR-ECO-009](../../adr/ADR-ECO-009-memory-ownership-and-boundaries.md) (2026-12-16). Historical 2026-12-08 prototype audit preserved below; ownership and integration mechanism are now governed by ADR-ECO-009.

> **Ownership note (MEM-017, 2026-12-16):** The 2026-12-08 disposition below proposed keeping storage solely in a Kit `packages/memory` package and discarding `agent-memory-kit`'s SQLite store, CLI, and MCP surface. **[ADR-ECO-009](../../adr/ADR-ECO-009-memory-ownership-and-boundaries.md) supersedes that decision:** `agent-memory-kit` is the single authoritative owner of persistent shared, cross-session, and cross-agent memory, observations, learnings, retrieval, memory storage, and adapters (`AgentMemoryPort`). `agentic-sdlc-kit` owns lifecycle state, task journals, evidence, and governance records; `nexum` owns runtime state, execution checkpoints, and recovery; both Kit and Nexum consume shared memory only through versioned `AgentMemoryPort` / `MemoryPort` contracts (gated on MEM-018 and MEM-019).

## 1. Standalone repository

| Field              | Value                                                                                                                                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL                | https://github.com/shubhamtaywade82/agent-memory-kit                                                                                                                                                                                                             |
| Visibility         | Public (already public before this step; not changed)                                                                                                                                                                                                            |
| Default branch     | `main`, unchanged at `ff997b30e5a22f8819601ed8ec6863edaf4547e8` (README-only initial commit)                                                                                                                                                                     |
| Development branch | `ccr-2f2daef6-ydd4g8`, created by this step                                                                                                                                                                                                                      |
| Published head     | `eea98c50aa48600cbdfeeec3949889f322b35390`                                                                                                                                                                                                                       |
| Published commits  | `7bb35b13bd41a5d37fcb3cdb4aca133c9f1dde92` chore: establish standalone agent memory kit · `6528c1bf35e16c27e8b8ebce9eccfd95ac434d60` docs: add architecture and prototype audit · `eea98c50aa48600cbdfeeec3949889f322b35390` ci: add build and test verification |
| Push               | Non-force, fast-forward from `ff997b3`. No history rewritten. No pull request opened.                                                                                                                                                                            |

**CI on the published head** (run `47993378558`): `test (node 22.16)` success, `test (node 24)` success.

## 2. Provenance of the source

- Source: the uploaded archive `agent-memory-kit.zip`. The original is preserved unmodified and was extracted to a scratch directory.
- SHA-256 of the archive: `b92ce516b556d16936de8e2732b1d82f932afbc5a526113d98dd95d359095b33`.
- The uploaded `agent-memory-kit-0.1.0.tgz` has `dist/src` identical to the archive's build output.
- The archive had no lockfile. The baseline commit adds one, generated from the archive's `package.json`.

## 3. Verification of the published head

| Check                                                                                               | Result                                                                          |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `npm ci` against the lockfile, Node 22.23.5 and 24.22.3                                             | Pass                                                                            |
| `npm run typecheck`                                                                                 | Pass on both                                                                    |
| `npm test`, 14 tests                                                                                | 14/14 on both                                                                   |
| `npm pack --dry-run`                                                                                | 51 files; `dist/src`, README, LICENSE, `.env.example`, examples, `package.json` |
| `npm audit`                                                                                         | 0 findings                                                                      |
| README standalone install: tarball install, `agent-memory install claude-code`, `agent-memory init` | Pass                                                                            |
| Secret-shape scan of the tracked tree                                                               | No matches outside the documented probe strings in the audit                    |
| Lint and format                                                                                     | Not configured in the prototype. Not run                                        |

No new failures were introduced. The prototype's defects are listed in §5 and are reproducible, but no existing test covers them.

## 4. Reuse disposition

The full table, with reasons, is in the standalone `docs/PROTOTYPE_AUDIT.md` §6.

**Port (with tests and provenance, after the integration decision):**

- `redaction.ts`: after its patterns are extended (F2) and its write-path coverage is fixed (F1).
- `token-estimator.ts`: unchanged.
- `toFtsQuery` and `rrf` in `memory-service.ts`: reviewed. Query quoting is correct. RRF is standard `1/(k+rank)`, 1-based, with k = 60.
- `RuleBasedCompressor.compress`: deterministic and tested indirectly.
- `cosineDistance` and the Ollama embedding client: as optional adapters, with dimension checks (F9).
- `OpenAICompatibleCompressor`: as an optional adapter, only after a live test (F17) and after F1 is fixed.

**Rewrite:**

- Session summary and capture orchestration (`memory-service.ts`): F1, F3, F10, F11.
- Claude Code hook: as a host adapter, with recalled memory labelled as untrusted evidence (F5) and project identity from the Kit (F15).
- MCP tool semantics `mem_index` → `mem_search` → `mem_get` → `mem_stats`: kept as the contract, reimplemented on the Kit's own server with scope taken from the runtime, not from the caller (F4, F13, F14).

**Discard:**

- The standalone MCP server process (`src/mcp/server.ts`). The directive forbids porting it.
- The standalone CLI and `installClaudeCode`. The directive forbids an independent host installer. Its merge-not-replace behaviour is a requirement for the Kit's installer.
- The standalone SQLite store and `.agent-memory/memory.db` default. Persistence stays in the Kit under `kitStateRoot` (DR-3). The standalone schema is used only as reference for the Kit schema.
- `factory.ts` (`.env` loader and environment defaults). Replaced by Kit configuration.
- `examples/`. Imports the package by name and is not compiled.

## 5. Security and correctness findings

These are open in the standalone repository and are not fixed by this step. The full list with locations and reproduction steps is in `docs/PROTOTYPE_AUDIT.md`.

| ID     | Severity       | Finding                                                                                                                                                                              |
| ------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1     | High           | Session prompts are stored, summarised and re-injected without redaction                                                                                                             |
| F2     | High           | Redaction misses AWS key IDs, Google API keys, URL-embedded credentials and JWTs                                                                                                     |
| F3     | High           | Session summaries drop the session's observations when the project has more than 200 newer observations                                                                              |
| F4     | High           | Project scoping at the MCP boundary is set by the caller                                                                                                                             |
| F5–F20 | Medium to Info | Recalled memory not labelled as untrusted; no schema versioning; no delete or retention; full-scan semantic search; embedding model not recorded; per-turn summarisation; and others |

F1–F4 block use with real prompts or any shared storage. They must be fixed test-first in the port.

## 6. Integration boundary and mechanism (superseded by ADR-ECO-009)

Under [ADR-ECO-009](../../adr/ADR-ECO-009-memory-ownership-and-boundaries.md), `agent-memory-kit` owns persistent shared memory storage and retrieval directly, and exposes the versioned `AgentMemoryPort` adapter implementing `@agentic-sdlc-kit/contracts`'s `MemoryPort`. Kit and Nexum consume shared memory through that versioned adapter/contract boundary once MEM-018 and MEM-019 pass. No second shared-memory store (`packages/memory` or independent `memory.db`) is permitted in Kit or Nexum.

*Historical 2026-12-08 evaluation (retained for reference only):*

The Kit's `packages/memory` is the only memory authority, as ADR-0031 requires. The standalone repository supplies algorithms. It supplies no storage authority, and the Kit does not read its database.

The plan leaves the mechanism open. The options and the recommendation are in the standalone `docs/INTEGRATION.md` §3:

- **A. Port with provenance (recommended).** Keeps `packages/memory` importing only contracts, so no ADR-0031 amendment or checker change is needed. Risk: drift between two copies. Mitigation: upstream SHA recorded in each port, and a shared fixture corpus run in both repositories.
- **B. Versioned npm dependency.** Requires amending ADR-0031 §4 and the architecture checker, a dependency approval, and publishing the standalone package, which is not on npm.
- **Rejected:** git submodule (the directive forbids it) and a workspace package (the repositories are separate).

**Decision record:** Option A/B below are superseded by [ADR-ECO-009](../../adr/ADR-ECO-009-memory-ownership-and-boundaries.md): `agent-memory-kit` is the authoritative shared-memory owner consumed via versioned `AgentMemoryPort` / `MemoryPort` contracts, gated on MEM-018 and MEM-019.

## 7. Migration and deprecation note (superseded by ADR-ECO-009)

Under ADR-ECO-009 §4:

- Existing memory stores are preserved non-destructively during migration; nothing is rewritten or discarded in place.
- `agent-memory-kit` owns SQLite schema migrations, persisted `projectId` binding, fail-closed corrupt-store handling, and `--dry-run` import/migration paths.
- `agentic-sdlc-kit` retains legacy `MemoryEntry` / `EngineeringMemoryEntry` compatibility reads under `kitStateRoot()` and coordinates non-destructive export of shared observations/learnings into `agent-memory-kit`, while keeping lifecycle journals, evidence, and governance records (`ADR-0030`, `ADR-0038`) in Kit storage.
- `nexum` keeps runtime execution checkpoints and recovery separate from shared memory.

*Historical 2026-12-08 note:*

- No data is migrated. The standalone `.agent-memory/memory.db` is not read by the Kit. Whether a one-time import tool is needed is undecided and depends on DR-3 and D4.
- The standalone MCP server and installer are not shipped with the Kit. The Kit's MCP server and installer are the only ones.
- The standalone repository remains an independent project with its own tests and CI. It is not declared deprecated. That is a maintainer decision.

## 8. Remaining work (re-scoped to MEM-018 and MEM-019)

Per ADR-ECO-009 §5, shared-memory integration into Kit (`KIT-012`) and Nexum (`NEX-006` / `MEM-009`) is blocked until:

1. **MEM-018** passes (`MemoryPort` / `AgentMemoryPort` conformance, `--dry-run` zero-write import, fail-closed corrupt-store handling, unreviewed recall returning `pending`; tests T-01..T-07).
2. **MEM-019** passes (pinned production SQLite driver, loopback-only providers through `ollama-sdk`, persisted `projectId`, exact version pins; tests T-08..T-12 and T-18).
