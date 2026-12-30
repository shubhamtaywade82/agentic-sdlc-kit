# Host Conformance Levels

Status: current as of v2.7.1 (2026-12-17); Claude Code verified level corrected 2026-12-18; OpenCode raised to 3 (scripted model) 2026-12-19; Claude Code raised to 3 (scripted model) 2026-12-23; Gemini CLI raised to 2 (scripted model) 2026-12-24; Aider verified level 0 (runtime instruction delivery) 2026-12-24; claimed levels of Codex, Cursor and Aider lowered to their verified level 2026-12-24 (#370). Companion to `HOST_INTEGRATIONS.md`.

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
| Claude Code | 3 | 3 (scripted model) | CI job `claude-code conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/claude-code/run.mjs`) installs into a clean workspace and drives the real Claude Code CLI (@anthropic-ai/claude-code 2.1.319, headless `claude -p`) with a deterministic replay of the Messages API: the kit commands and skill load, `/kit-fix` expands with its arguments and the skill runs through the Skill tool (level 1), and the kit MCP server from `.mcp.json` connects and answers a tool call (level 2). The default `kit host install claude-code` activates the `sdlc-guard` plugin via `claude plugin install` (marketplace add then install), and the same job checks level 3: the plugin loads without plugin errors, its hook refuses `rm -rf .ai-kit`, `git push --force`, Bash and Write-tool writes to `.ai-kit/state`, `kit accept-changes` from Bash (human-only) and a write to `.claude/settings.json`, each with a structured reason, while an ordinary write still lands and nothing refused reaches the workspace. No real model has driven this trace. |
| Codex | 0 | 0 (runtime instruction delivery) | CI job `codex conformance` (`tooling/host-conformance/codex/run.mjs`) installs the `~/.codex/AGENTS.md` managed block and drives the real Codex CLI with a scripted Responses API replay: the block is present in the model's developer prompt and a session without the install does not see it. No kit commands, skills, MCP server or guard are installed for Codex, so levels 1-3 are not claimed. No real model has driven this trace. |
| Cursor | 0 | 0 | Configuration generation only: `kit host install cursor` writes `.cursor/rules/sdlc.mdc` and `.cursor/mcp.json`. No CI job drives a real Cursor session, so the MCP config is not verified and level 2 is not claimed. |
| Antigravity | 2 | 2 (scripted model) | CI job `agy conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/agy/run.mjs`) installs into a clean workspace and drives the real Antigravity CLI (agy 1.6.3, headless `agy --print`) with a deterministic replay of its Gemini-format gateway: the installed skill appears in agy's `Available skills` catalog and a scripted `read_file` returns its protocol markers (level 1), and the kit MCP server connects through agy's lazy `call_mcp_tool` meta-tool and answers `kit_work_route` with the governed `fix` route (level 2). agy gets no kit slash commands, hook or guard, so level 3 is not claimed. No real model has driven this trace. |
| Gemini CLI | 2 | 2 (scripted model) | CI job `gemini conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/gemini/run.mjs`) installs into a clean workspace and drives the real Gemini CLI (@google/gemini-cli 0.45.2, headless `gemini -p`) with a deterministic replay of the Gemini API and its router classifier: the `~/.gemini/GEMINI.md` block reaches the model's system instruction (`KIT_HOST=gemini` and the protocol marker) and `mcpServers.kit` in `~/.gemini/settings.json` connects and advertises the kit MCP tools (level 2), with a scripted `mcp_kit_kit_work_route` call returning the governed `fix` route; a baseline session without the install sees neither. Gemini CLI gets no kit-installed commands or skills, so level 1 is not claimed, and no kit hook or guard is installed, so level 3 is not claimed. No real model has driven this trace. |
| OpenCode | 3 | 3 (scripted model) | CI job `opencode conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/opencode/run.mjs`) installs into a clean workspace and drives the real OpenCode CLI (opencode-ai 1.19.6, headless) with a deterministic replay model: the kit commands and MCP server load and run (levels 1-2), and the guard plugin refuses five denied tool calls with structured reasons (level 3), then a bug fix completes through Red, Green, Refactor, review and the completion gate. The job covers OpenCode 1.x only: on 2.6.4 only the guard plugin, `KIT_HOST` and the MCP connection were checked, by hand (runner README). Not level 4: no isolated execution. No real model has driven this trace. |
| Aider | 0 | 0 (runtime instruction delivery) | CI job `aider conformance` (`.github/workflows/ci.yml`, runner `tooling/host-conformance/aider/run.mjs`) installs the project `CONVENTIONS.md` block and drives the real Aider CLI (aider-chat 0.86.2, headless `aider --read CONVENTIONS.md --message`) with a scripted OpenAI Chat Completions replay: the block reaches the request messages (`KIT_HOST=aider` and the protocol marker) and a baseline session without the install does not see it. Aider has no kit-installed commands, skills, MCP server or guard, so levels 1-3 are not claimed. No real model has driven this trace. |

Levels above are an honest starting assessment; raise a host's verified level only when a
conformance test exists and passes in CI. The claimed level is never set above the verified
level: raise both together when a CI conformance job proves the new level (#370). See ADR-0046 for the control-plane conformance model.
