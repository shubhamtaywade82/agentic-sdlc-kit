# Agentic SDLC Kit Shared Memory Platform — Execution Bundle

This bundle contains an implementation-ready specification for adding Claude-Mem-level persistent agent memory to the existing Agentic SDLC Kit, while preserving its CLSE and cross-repository sharing rules.

## Files

- `IMPLEMENTATION_PLAN.md` — architecture, repository baseline, feature parity matrix, 75 implementation tasks, task dependencies, delivery milestones, contracts, CLI/MCP/API targets, security invariants, tests, and final acceptance checklist.
- `AGENT_EXECUTION_PROMPT.md` — copy/paste prompt for Claude Code, Codex, Cursor, or another AI coding agent to execute the plan inside the repository.
- `tasks.json` — machine-readable task graph parsed from the plan, useful for turning tasks into GitHub issues or a project tracker.

## Recommended use

1. Place the three files in the repository under `docs/implementation/shared-memory/`.
2. Start an AI coding-agent session at the repository root.
3. Provide `AGENT_EXECUTION_PROMPT.md` and tell the agent to begin at `SMP-001`.
4. Require it to create/update `docs/implementation/shared-memory/PROGRESS.md` and execute milestones in order.
5. Do not declare full parity until the release acceptance checklist is met and the parity report identifies all unsupported host capabilities.

The specification is based on a remote GitHub source review dated 2026-12-08. It is not a report that the implementation has already been performed or verified.
