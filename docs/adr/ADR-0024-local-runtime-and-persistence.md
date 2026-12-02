# ADR-0024: Local runtime, persistence, and the agentic-mods boundary

Status: Proposed
Date: 2026-11-28
Related ADRs: ADR-0004, ADR-0006, ADR-0010, ADR-0021, ADR-0023

## Context

ADR-0023 needs rule retrieval, indexed knowledge, and execution history.
Facts at `6e9af50`:

- Persistence is file-based under `.ai-kit` (`core/src/workflows/state-root.ts`):
  hash-chained JSONL journal (`journal.ts`), atomic JSON run state
  (`tdd-run-store.ts`), `state/memory.json` (`learning/memory-store.ts`).
- No package depends on SQLite. Root engines are Node `>=20.11.0`;
  built-in `node:sqlite` requires Node 22.5+, so it cannot be assumed.
- `kit mcp` is stdio-only and exposes three tools (`kit_next`,
  `kit_phase`, `kit_status`) via `callAgentTool`, which lives in
  `cli/src/application/agent-tools/dispatch.ts`.
- `check-architecture.ts`: `core` imports only `contracts`; `cli` imports
  only `core` and `contracts`; packages not listed in `PACKAGES` are not
  scanned at all.
- agentic-mods: `run-observer` keeps an in-memory `TraceStore`;
  `learning-ledger` persists `ledger.json` under `.agentic-mods/`; mods
  share state via `$.state`/`$.store`; it has no MCP server.

## Decision

### 1. Ownership

The kit owns engineering intelligence and persistent state; agentic-mods
consumes it through an **optional** `kit-bridge` mod and keeps working
without the kit. Mods never open the kit's database. The kit never imports
Claude Code or mod APIs.

### 2. Storage split — git and the journal stay authoritative

| Data                                   | Home                                                   |
| -------------------------------------- | ------------------------------------------------------ |
| Approved rules, ADRs, patterns         | Git-tracked YAML/Markdown (`.ai-kit/constitution/`)    |
| Audit history                          | Existing hash-chained JSONL journal (unchanged)        |
| Indexes, retrieval (FTS5), telemetry   | SQLite — a **rebuildable cache**, never sole truth for approved rules |
| Large artifacts                        | `.ai-kit/artifacts/`                                   |

Deleting the SQLite file must lose nothing that cannot be regenerated
from git and the journal (telemetry excepted, subject to retention).

### 3. Ports in contracts, adapters outside core

Storage ports are defined in `contracts`; the SQLite implementation is a
separate package (`storage-sqlite`, allow-list: `contracts`), composed and
injected by `cli`. Core never imports a driver. Any new package must be
added to `check-architecture.ts` `PACKAGES`, and `cli`'s allow-list
updated, in the same change. The driver (likely `better-sqlite3`, a native
addon) is chosen only after a packaging spike across supported OSes and
Node versions, and needs explicit dependency approval.

### 4. Sequence — embedded first

1. Embedded mode: CLI/MCP process opens local SQLite behind the port.
2. Expand `kit mcp` with read-only constitution tools
   (`kit_rules_resolve`, `kit_rules_evaluate`; done). Moving the transport-
   neutral dispatch (`callAgentTool`) out of `cli` into `core` is deferred
   until a runtime package needs it: no package can import `cli`, but
   nothing outside `cli` serves tools yet.
3. **agentic-mods contract = versioned `kit … --json` CLI commands.**
   Mods have no MCP client and `$.process.run` is request/response; the
   existing bridge (`agentic-mods` `packages/core/src/kit-bridge.ts`,
   `mods/workflow-conductor/src/kit-run.ts`) already drives the kit this
   way. MCP serves other hosts. Output schemas are zod contracts
   (`schemaVersion`), parsed strictly on the mods side.
4. Only when concurrent multi-client shared state is demonstrated:
   optional `kitd` and Streamable HTTP, bound to `127.0.0.1` with origin
   validation and authentication. Transport must not fork the engine.

### 5. Failure and data policy

- Enforcement **fails closed** if the policy snapshot is missing or
  invalid; observability **fails open** and never blocks the user.
- Hooks use a cached, versioned policy snapshot; no network round trip
  per `tool.call`.
- Telemetry is batched, redacted, and structured (outcome, modules,
  durations); no raw prompts, tool payloads, or source files.

## Deferred (explicitly not now)

PostgreSQL team mode, embeddings/vector DB, Redis, Kafka, Kubernetes
deployment, a large relational schema. Start with rules index,
rule evaluations, memories (FTS5), and events; add tables when a consumer
exists. WAL SQLite must not be shared over network filesystems — team
deployments need a server database, which is a later ADR.

## Honest limits

- SQLite adds a native dependency and a packaging matrix.
- A cache that can be rebuilt still needs migration and corruption tests.
- This ADR commits to boundaries, not to an implementation schedule.

## Alternatives considered

- **Daemon first**: rejected — lifecycle, auth, and port-security cost
  before any proven need.
- **SQLite as primary store for rules**: rejected — approved standards
  must be reviewable in git diffs.
- **Per-mod databases/MCP servers**: rejected — duplicate sources of
  truth.

## Amendment (2026-12-02, ADR-0029)

The MCP server serves eleven tools, not three. The three-tool statement in the Decision section above described the server when it was written. The tool registry (`AGENT_TOOL_NAMES`, held equal to the served tools and to the README by tests) is now the authority. The server runs on the MCP TypeScript SDK v2 (ADR-0029), and the kit consumes external MCP servers only through the broker that ADR describes.
