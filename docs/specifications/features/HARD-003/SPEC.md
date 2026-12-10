# HARD-003: Control-Plane Protection and Cryptographic Integrity Pinning

## Overview

Harden Mode 1 agent execution (`P0-01`, `P0-02`, `P0-05`, `P0-06`) so an executing provider cannot tamper with `.ai-kit/**`, `docs/plans/**`, or `docs/specifications/**` via generated runtime permissions or undetected worktree file edits/symlinks.

## Problem

1. `deriveClaudeCodePermissionConfig` grants `Edit(<worktreeRoot>/**)` without excluding Kit control-plane paths (`.ai-kit/**`, `docs/plans/**`, `docs/specifications/**`).
2. `orchestrator.ts` re-reads `SPEC.md`, `plan.json`, `.ai-kit/project.yml`, and `.ai-kit/state/feature-runs/<id>.json` inside `worktreeRoot` without comparing SHA-256 digests against a host-anchored snapshot stored outside the worktree.

## Scope

### In Scope
- Emit explicit `disallowedTools` rules for `Write`/`Edit`/`NotebookEdit` under `<writablePath>/.ai-kit/**`, `<writablePath>/docs/plans/**`, and `<writablePath>/docs/specifications/**` in `permission-config.ts`.
- Add `captureControlPlaneDigests`, `captureControlPlaneFileDigest`, and `verifyControlPlaneDigests` (using `lstat` symlink refusal + SHA-256) in `packages/core/src/workflows/tdd-run-store.ts`.
- Store `controlPlaneDigests` in host-side `OrchestrationState` (`opts.projectRoot`) and verify integrity before and after agent invocations and before `finalizeFeatureRun` in `orchestrator.ts`.
- Add permission-denylist tests in `permission-config.test.ts` and adversarial tampering/symlink tests in `orchestrator.test.ts`.

### Out of Scope
- OS-level container/sandbox isolation (`P1-08`).
- Cross-process workflow lockfiles (`P1-03`).

## Actors

- Orchestrator: pins and verifies control-plane digests from host state outside worktree
- AgentProvider: scoped to application files via allowlist and control-plane denylist

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Claude permission derivation | extend | `packages/cli/src/application/agent/providers/claude-code/permission-config.ts:128-179` |
| TDD run store path & IO | extend | `packages/core/src/workflows/tdd-run-store.ts:1-109` |
| Feature orchestrator loop | extend | `packages/cli/src/application/agent/orchestrator.ts:90-104,365-578` |

## Functional Requirements

- FR-001: Include explicit control-plane `disallowedTools` entries when `repository.write` is granted across `writablePaths`.
- FR-002: Persist host-anchored SHA-256 digests for `SPEC.md`, `plan.json`, `.ai-kit/project.yml`, and the active feature-run state file; update the run-state digest only around Kit-owned writes.
- FR-003: Refuse continuation or finalization (`VERIFICATION_FAILED`) if any control-plane file digest changes or becomes a symbolic link during agent execution.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` baselines.
- NFR-002: Keep `tdd-run-store.ts` <= 300 lines and new helpers <= 30 lines each.

## Acceptance Criteria

- ACC-001: `deriveClaudeCodePermissionConfig` includes `Edit`, `Write`, and `NotebookEdit` deny rules for `.ai-kit/**`, `docs/plans/**`, and `docs/specifications/**` under every writable path.
- ACC-002: An adversarial `MockAgentProvider` mutating `plan.json`, `.ai-kit/project.yml`, `feature-runs/<id>.json`, or replacing `SPEC.md` with a symlink inside the worktree causes `runFeatureOrchestration` to fail closed without completing.

## Edge Cases

- Resume runs retain and verify the host-persisted `controlPlaneDigests` captured during initial start.
- Rejected Red attempts triggered legitimately by `runTddPhase` update only the Kit-owned `runState` digest so valid retries continue working.

## Dependencies

- `HARD-001` and `HARD-002` baseline checks.

## Risks

- RISK-001 (low): Symlink checks reject synthetic symlinks inside control-plane directories; intentional design per security invariant.

## Open Questions

- Q-001: None (directly addresses `P0-01`, `P0-02`, `P0-05`, `P0-06`).
