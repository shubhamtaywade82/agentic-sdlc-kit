# REV-003: Kit Review CLI Command, Code-Intelligence Context, and MCP Tools

## Overview

Expose first-class code review through `kit review <id> <start|collect|analyze|resolve|verify|status>`, `kit next` support, code-intelligence provenance attachment, and `kit_review_*` MCP tools.

## Problem

`REV-001` and `REV-002` built the review state machine and deterministic scanner pipeline, but hosts and developers do not yet have CLI subcommands, git diff/provenance collection, or MCP tools to drive reviews end-to-end.

## Scope

### In Scope
- Implement `review-service.ts` in `packages/cli` bridging git diff detection, `runReviewScanners`, `CodeIntelligenceProvider` (`changedFilesImpact` + `unverifiedNotes`), and `core` review workflow functions.
- Implement `kit review` CLI command in `packages/cli/src/commands/review.ts`, register it in `dispatcher.ts`, and extend `kit next` for review runs.
- Register `kit_review_status`, `kit_review_collect`, `kit_review_findings`, and `kit_review_resolve` in `AGENT_TOOL_NAMES`, `dispatch.ts`, `mcp-server.ts`, and `README.md`.

### Out of Scope
- Stack pack metadata expansion and external MCP catalog additions (covered in `REV-004`).

## Actors

- Developer: runs `kit review` locally in a repository
- HostAgent: drives review loops via `kit next --json` and `kit_review_*` MCP tools

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Review workflow state machine | reuse | `packages/core/src/workflows/review/review-workflow.ts` |
| Deterministic scanner runner | reuse | `packages/cli/src/application/review/scanner-runner.ts` |
| Code-intelligence provider bridge | reuse | `packages/cli/src/application/code-intelligence/rfe-bridge.ts:150` |
| CLI dispatcher & actor resolution | reuse | `packages/cli/src/application/dispatcher.ts`, `packages/cli/src/commands/feature.ts:56` |
| Agent MCP tool server & registry | extend | `packages/cli/src/application/agent-tools/dispatch.ts`, `packages/cli/src/application/agent-tools/mcp-server.ts:31` |

## Functional Requirements

- FR-001: Pin `baseRef`, `headRef`, git `revision`, changed files, and optional code-intelligence provenance (`schemaVersion`, `revision`, `truncated`, `unverifiedNotes`) during review `start`/`collect`.
- FR-002: Provide `kit review <id> <start|collect|analyze|resolve|verify|status>` with `--json` output and fail-closed verification of finding paths and waivers.
- FR-003: Expose `kit_review_status`, `kit_review_collect`, `kit_review_findings`, and `kit_review_resolve` over MCP with strict Zod validation.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts`.
- NFR-002: Keep functions <= 30 lines, files <= 300 lines, nesting <= 3 levels, and parameters <= 4.

## Acceptance Criteria

- ACC-001: `review-service.ts` collects git diff files, executes scanners, attaches code-intelligence provenance when enabled (failing open or closed per profile), and verifies runs against current `HEAD`.
- ACC-002: `kit review` drives a complete review run (`start` -> `collect` -> `analyze` -> `resolve` -> `verify`) and `kit journal <id> --verify` passes.
- ACC-003: `AGENT_TOOL_NAMES`, `TOOLS` in `mcp-server.ts`, `dispatch.ts`, and `README.md` agree on all `kit_review_*` tools and pass `mcp-server.test.ts` + `dispatch.test.ts`.

## Edge Cases

- Non-git or empty-diff targets accept explicit `--files` or fail closed with a clear message.
- Missing `findings` file or malformed JSON in `analyze` fails with exit code 1 or 2 without mutating state.

## Dependencies

- `REV-001` review workflow & `REV-002` scanner runner.

## Risks

- RISK-001 (low): Updating `AGENT_TOOL_NAMES` affects `dispatch.test.ts`, `mcp-server.test.ts`, and `README.md`; all three are updated together in `TASK-003`.

## Open Questions

- Q-001: None (resolved)
