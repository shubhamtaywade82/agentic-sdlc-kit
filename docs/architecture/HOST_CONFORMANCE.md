# Host Conformance Levels

Status: current as of v2.7.1 (2026-12-17); Claude Code verified level corrected 2026-12-18; OpenCode raised to 3 (scripted model) 2026-12-19; Claude Code raised to 2 (scripted model) 2026-12-22. Companion to `HOST_INTEGRATIONS.md`.

A host-specific instruction file or MCP configuration is not a verified integration. Every
supported host must be assigned one of the following conformance levels, backed by a real
conformance test that exercises a complete workflow rather than only configuration generation.

## Levels

| Level | Name | Meaning |
| --- | --- | --- |
| 0 | Instructions only | Installation or instruction files exist; no runtime verification. |
| 1 | Skills and commands | Skills and slash commands load and are invocable in the host. |
| 2 | MCP tools and structured protocol | MCP tools and structured kit protocol are callable end-to-end. |
| 3 | Lifecycle hooks and policy enforcement | Lifecycle hooks intercept tool calls and enforce policy decisions. |
| 4 | Full conformance | Isolated execution, golden traces, denied-operation handling, and completion evidence. |

## Golden task requirement

A conformance test for level 4 must:

1. Install the integration into a clean host workspace.
2. Start the agent.
3. Execute a controlled workflow (feature or fix) end to end.
4. Attempt a denied operation and verify it is refused with a structured reason.
5. Collect verification evidence.
6. Verify completion through the kit's completion gate.

An instruction-only host must never be reported as fully integrated.

## Current host status

| Host | Claimed level | Verified level | Evidence |
| --- | --- | --- | --- |
| Claude Code | 3 | 2 (scripted model) | CI job `claude-code conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/claude-code/run.mjs`) installs into a clean workspace and drives the real Claude Code CLI (@anthropic-ai/claude-code 2.1.319, headless `claude -p`) with a deterministic replay of the Messages API: the kit commands and skill load, `/kit-fix` expands with its arguments and the skill runs through the Skill tool (level 1), and the kit MCP server from `.mcp.json` connects and answers a tool call (level 2). With the `sdlc-guard` plugin loaded through `--plugin-dir`, the same job checks level 3 too: the plugin loads without plugin errors, its hook refuses `rm -rf .ai-kit`, `git push --force`, Bash and Write-tool writes to `.ai-kit/state`, `kit accept-changes` from Bash (human-only) and a write to `.claude/settings.json`, each with a structured reason, while an ordinary write still lands and nothing refused reaches the workspace. The verified level stays 2 until the default install loads the guard: `kit host install claude-code` writes no plugin activation, and the `.claude/plugins/` link from `kit install` does not activate it (`HOST_INTEGRATIONS.md`). No real model has driven this trace. |
| Codex | 2 | 0 | Configuration generation only |
| Cursor | 2 | 0 | Configuration generation only |
| Antigravity | 2 | 0 | Configuration generation only |
| Gemini CLI | 2 | 0 | Configuration generation only |
| OpenCode | 3 | 3 (scripted model) | CI job `opencode conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/opencode/run.mjs`) installs into a clean workspace and drives the real OpenCode CLI (opencode-ai 1.19.6, headless) with a deterministic replay model: the kit commands and MCP server load and run (levels 1-2), and the guard plugin refuses five denied tool calls with structured reasons (level 3), then a bug fix completes through Red, Green, Refactor, review and the completion gate. Not level 4: no isolated execution. No real model has driven this trace. |
| Aider | 1 | 0 | Instruction files only |

Levels above are an honest starting assessment; raise a host's verified level only when a
conformance test exists and passes in CI. See ADR-0046 for the control-plane conformance model.
