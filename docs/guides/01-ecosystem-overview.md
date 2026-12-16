# Ecosystem overview and component chooser

The agentic SDLC ecosystem is one governed platform of independently installable components. The canonical ownership matrix and machine-readable inventory live in [`ecosystem/registry.json`](../../ecosystem/registry.json) (see [the registry documentation](../architecture/ecosystem-registry.md)); the boundary decisions are recorded in `docs/adr/ADR-ECO-001` … `ADR-ECO-009`.

## Architecture in one page

```
                 PROJECT / REPOSITORY
   SDK | Gem | Rails App | Trading Bot | Agent | Workbench | Internal Tool
                                 |
                 Project Profile + Setup Guide (.ai-kit/project.yml)
                                 |
                +----------------+-----------------+
                |                                  |
     AGENTIC SDLC GOVERNANCE            CI / DELIVERY AUTOMATION
        agentic-sdlc-kit                       ci-agent
     contracts / core / CLI               core / adapters / Action
     MCP / host integrations             .nemesis/ci-agent.yml
                |                                  |
        +------+--------+            +-----------+----------+
        |              |            |                      |
   Skills / Mods   Runtimes    GitHub Workflows     Model Adapter
   agentic-mods   nexum        engineering-workflows ollama-sdk /
   skill packs    agentic-runtime npm-release-kit    ollama-client
                  agent-runtime
```

## What to install, per need

| You want | Install | Notes |
|---|---|---|
| Lifecycle governance for your project | `@agentic-sdlc-kit/cli` (Kit Core) | Project profiles, feature/fix workflows, TDD state, task journals, evidence, deterministic verification. Optional: MCP server, host integrations. |
| Persistent shared cross-session memory | `@shubhamtaywade82/agent-memory-kit` | Single authoritative owner of shared memory, observations, retrieval, and `AgentMemoryPort` (ADR-ECO-009). Integration gated on MEM-018 and MEM-019. |
| Advisory AI review/diagnosis/fix on CI | `shubhamtaywade82/ci-agent` Action + `.nemesis/ci-agent.yml` | COMMENT-only review, opt-in bounded autofix. Deterministic CI stays independent. |
| Claude Code mods | `agentic-mods` marketplace/presets | Kit lifecycle integration only through the bridge package. |
| Stack skills for coding agents | `node-agent-skills`, `ruby-agent-skills`, `react-agent-skills`, `operator-persona-skills` | Commit-pinned installs recorded by `kit skills`. |
| Ollama access (TypeScript) | `@nemesis-oss/ollama-sdk` | |
| Ollama access (Ruby) | `ollama-client` gem | Separate product from the TS SDK. |
| Agent runtime (TypeScript) | `agentic-runtime` | Depends on ollama-sdk. |
| Agent runtime (Ruby) | `agent-runtime` gem | Depends on ollama-client. |
| Agent harness | `nexum` | Kit protocol pinned; owns runtime state and checkpoints; never a second lifecycle or shared-memory authority. |
| Reusable CI/security workflows | `engineering-workflows` | Pin by commit SHA; read docs/CONTRACTS.md first. |
| npm release automation | `npm-release-kit` | Sole npm publication authority (ADR-ECO-004). |
| Portable Claude configuration | `claude-config` | Install/update/uninstall with managed blocks and backups. |

## What is optional

Everything except the Kit Core and your project's own deterministic CI. A project using the Kit CLI does not need the Claude marketplace, an agent runtime, or model credentials. Optional components can be added and removed without resetting the project profile.

## Status honesty

The registry records `adoptionStatus` and `confidence` for every component. `engineering-workflows` is `not-adopted` until real callers run it; adjacent repositories (like `zai-ci-bridge`) are not dependencies until evidence exists. Check the registry before relying on an integration.
