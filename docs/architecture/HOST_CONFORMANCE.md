# Host Conformance Levels

Status: current as of v2.7.1 (2026-12-17); Claude Code verified level corrected 2026-12-18. Companion to `HOST_INTEGRATIONS.md`.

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
| Claude Code | 3 | 0 | No runtime conformance test yet. CI runs `claude plugin validate` on each plugin, a static manifest check (`.github/workflows/ci.yml` `mods` job), and unit tests of the hook policy functions in `plugins/sdlc-guard/tests`. No CI job has observed a hook intercept a live Claude Code tool call: the `live agent` job skips when `ANTHROPIC_API_KEY` is not set, and its smoke test does not exercise hooks. |
| Codex | 2 | 0 | Configuration generation only |
| Cursor | 2 | 0 | Configuration generation only |
| Antigravity | 2 | 0 | Configuration generation only |
| Gemini CLI | 2 | 0 | Configuration generation only |
| OpenCode | 2 | 0 | Configuration generation only |
| Aider | 1 | 0 | Instruction files only |

Levels above are an honest starting assessment; raise a host's verified level only when a
conformance test exists and passes in CI. See ADR-0046 for the control-plane conformance model.
