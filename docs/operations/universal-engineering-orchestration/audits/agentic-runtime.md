# Audit: `agentic-runtime`

- Snapshot date: 2026-12-22
- Status: **Traced**. This record is a source-control state snapshot and a code inspection. It is not a behavior audit and it is not acceptance evidence.
- Proposed local role: Undetermined pending audit. The Phase 0 audit lists it as `agent-runtime-typescript`.
- Path: `/home/nemesis/projects/nemesis-workspace/agent-harnesses/agentic-runtime`
- Revision control: Git repository
- Branch: `main`
- Commit: `34f1e68` (`34f1e68e6b74cc0ad1252802108fff70be0d136c`)
- Last commit date: 2026-12-18
- Dirty working-tree entries: 1 (unrelated developer work; preserved)
- Integration pointer (`docs/integrations/universal-engineering-orchestration.md`): present, not committed
- Agent instruction pointer: AGENTS.md (UEO section added during the pointer work)

## What this repository is

A model-agnostic TypeScript runtime for autonomous agents. It implements four architectural pillars (Brain, Hands, Memory, Loop) with a normalized capability layer (native tools + MCP), hardware-aware concurrency, human approval gates, progressive tool discovery, dispute resolution and terminal report sealing. It is a pure library with no application entry point.

## UEO-relevant inspection (read only)

- The repository has no UEO-related code beyond the integration pointer. No reference to universal engineering orchestration, work packages, acceptance scenarios or roadmap stages appears in its source.
- It has an `orchestration` module (`src/orchestration/agent-spec.ts`, `src/orchestration/index.ts`) defining `AgentSpec`, `AgentRegistry`, `AgentInstance`, `createAgentInstance` and `STANDARD_AGENT_SPECS`. Multi-agent coordination is spec/registry-level only; no scheduler or message bus is present.
- It has its own policy layer (`src/policy/`), approval gates (`src/sentinel/gate.ts`), and memory layer (`src/memory/context-manager.ts`).

## State writes

- No file-system, database or store persistence in `src/`. State is in-memory only.
- `src/memory/context-manager.ts:52`: `ContextManager.lane: ChatMsg[]` (mutable working memory); `pinLines`, `digestions`.
- `src/sentinel/gate.ts:90-121`: `criticalQueue`/`normalQueue` arrays.
- `src/capability/router.ts:114`: `manifests: Map`.
- `src/capability/capability-index.ts:167`: `byId: Map`.
- `src/session/runtime.ts:197`: `trustMap()`.
- `src/mcp/registry.ts`: stateful server registry (not inspected in detail; unverified).

## State readers

- No state read-back from disk in `src/`. Reads are in-memory: `ContextManager.lane`, registries' `Map.get`, session `trustMap()`. External consumers read via public API exports (`src/index.ts`).

## External consumers (verified imports)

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

## Limits of this record

- The overlap with `nexum` is unverified. The Phase 0 audit lists `agentic-runtime` as SHA-only.
- No acceptance evidence exists.
- The active pull requests were not reviewed for code content.

## Evidence

- Phase 0 audit: `docs/audits/ecosystem-phase0-2026-12-20/ECOSYSTEM_AUDIT.md` section 2 (repository and commit matrix) and section A1.
- Migration map: `ECOSYSTEM_MIGRATION_MAP.md` (target repository responsibilities).
- Consumer and state inventory: `audits/CONSUMER-STATE-INVENTORY.md` (nexum traced, agentic-mods traced, agentic-runtime now traced).
  EOF
  echo "agentic-runtime audit record updated"
