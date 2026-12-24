# Audit: `agentic-runtime`

- Snapshot date: 2026-12-24
- Status: **Unaudited**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Undetermined pending audit. The Phase 0 audit lists it as `agent-runtime-typescript`.
- Path: `/home/nemesis/projects/nemesis-workspace/agent-harnesses/agentic-runtime`
- Revision control: Git repository
- Default branch: `main`
- Origin/main head: `7f3b8f1` (`7f3b8f1190a90e7a77c5c93dc401de1e0b0245c4`), 2026-12-21T02:10:09+05:30, docs commit adding the UEO integration pointer
- Local branch: `main` at `7f3b8f1` (clean)
- Dirty working-tree entries: 0
- Latest tag observed: none (package `@nemesis-oss/agentic-runtime` `0.2.1`)
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): present on origin/main and locally (status Unaudited)
- Agent instruction pointer: `AGENTS.md` present (UEO section present)

## What this repository is

A model-agnostic TypeScript runtime for autonomous agents: Brain, Hands, Memory and Loop pillars, with a normalized capability layer (native tools plus MCP), hardware-aware concurrency, human approval gates, progressive tool discovery, dispute resolution and terminal report sealing. It has its own `orchestration` module. It is a pure library with no application entry point.

## UEO-relevant inspection (read only)

- The repository has no UEO-related code beyond the integration pointer. No reference to universal engineering orchestration, work packages, acceptance scenarios or roadmap stages appears in its source.
- It has an `orchestration/` directory, which overlaps in name with the role claimed for `nexum` (agent harness and autonomous engineering orchestration). Whether the two overlap in behavior, or whether one depends on the other, was not established. Superseded on dependency by the 2026-12-22 file-level inspection: neither depends on the other (see Relationship to nexum).
- It is not a consumer of the Kit's contracts: `package.json` declares peers `@nemesis-oss/ollama-sdk` and `zod`, with no `@agentic-sdlc-kit/*` dependency. Registry corrected 2026-12-24 from `verified` to `unverified`.
- It is not listed as a consumer of the Kit's contracts in the Phase 0 audit, and it has no UEO integration beyond the pointer.
- CI at `7f3b8f1`: `.github/workflows/ci.yml` (lint/build/test Node 22/24, zod 3.22/3.24 compatibility, tarball consumer verification) and advisory `ai-review.yml`.
- It has an `orchestration` module (`src/orchestration/agent-spec.ts`, `src/orchestration/index.ts`) defining `AgentSpec`, `AgentRegistry`, `AgentInstance`, `createAgentInstance` and `STANDARD_AGENT_SPECS`. Multi-agent coordination is spec/registry-level only; no scheduler or message bus is present.
- It has its own policy layer (`src/policy/`), approval gates (`src/sentinel/gate.ts`), and memory layer (`src/memory/context-manager.ts`).

_Added 2026-12-22 from the unmerged branch `docs/universal-engineering-orchestration`; traced at `34f1e68`. The header commit `7f3b8f1` changes only `AGENTS.md` and the integration pointer, so these findings hold there too. Line numbers were re-checked at `34f1e68` on 2026-12-24 and corrected below. Consumer paths in other repositories were not re-checked._

## State writes

- No file-system, database or store persistence in `src/`. State is in-memory only.
- `src/memory/context-manager.ts:49`: `ContextManager.lane: ChatMsg[]` (mutable working memory); `pinLines` (:52), `digestions` (:55).
- `src/sentinel/gate.ts:35-36`: `criticalQueue`/`normalQueue` arrays (filtered at :90-91, pushed at :121).
- `src/capability/router.ts:55`: `manifests` Map.
- `src/capability/capability-index.ts:153`: `byId` Map.
- `src/session/runtime.ts:197`: `trustMap()`.
- `src/mcp/registry.ts`: stateful server registry (not inspected in detail; unverified).

## State readers

- No state read-back from disk in `src/`. Reads are in-memory: `ContextManager.lane`, registries' `Map.get`, session `trustMap()`. External consumers read via public API exports (`src/index.ts`).

## External consumers (as recorded on the branch; not re-checked)

- `agentic-tui/src/tools.ts:7` imports `@nemesis-oss/agentic-runtime/mcp`.
- `crypto-trading/crypto-agent/vendor/research-agent/src/agent.ts` and `tools.ts` import root.
- `crypto-trading/trading-agent-ts/src/agentic/trading-runner.ts:20-23` imports `/loop`, `/hands`, `/memory`, `/core`.
- `ai-agents/local-agent-stack/node-worker/src/worker.js:13` imports root.
- `quant-libraries/market-intelligence/packages/research-agent/src/agent.ts` and `tools.ts` import root.

## Relationship to nexum

- No dependency either direction: nexum `package.json`/src contain no `agentic-runtime` reference; agentic-runtime `package.json` has no nexum dependency.
- Both are agent runtimes with overlap (ReAct loop, MCP, tools) but different scope: nexum is a full application (TUI, Docker, LSP); agentic-runtime is a library.
- Deep functional overlap is unverified.

## Relationship to the Kit

- No `@agentic-sdlc-kit/*` imports and no Kit CLI invocations in `src/` or `scripts/`.
- `.ai-kit/project.yml` exists (kit metadata only).
- `docs/agents/issue-tracker.md` notes coexistence with agentic-sdlc-kit.
- `docs/integrations/universal-engineering-orchestration.md` is a stub pointer only.

## UEO / work-intake code

- None in `src/`, `test/` or `examples/`. Only the integration stub doc and the issue-tracker coexistence note. No work-intake logic present.

## Proposed role, confirmed or rejected

- Role: **undetermined pending audit**. The repository is a runtime, not a confirmed provider or host for UEO.
- Universal work lifecycle, policy approval, evidence acceptance or completion authority: rejected. It must not own any of these.
- No decision has been made about whether it is a provider, a host, or neither.
- Default outcome for D5: excluded from AE-07 with a documented reason; inclusion requires a separate approved work package after role audit.

## Limits of this record

- The overlap with `nexum` is unverified. The Phase 0 audit lists `agentic-runtime` as SHA-only. Superseded on dependency by the 2026-12-22 file-level inspection (no dependency in either direction; see Relationship to nexum); behavioral overlap remains unverified.
- No acceptance evidence exists.
- The active pull requests were not reviewed for code content (none open).

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` section A1 and the repository and commit matrix.
- Migration map: `ECOSYSTEM_MIGRATION_MAP.md` (target repository responsibilities).
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md` (this repository inspected at file level 2026-12-22; branch traces not counted).
- Registry: `ecosystem/registry.json` (`agentic-runtime`), observed head `7f3b8f1`.
