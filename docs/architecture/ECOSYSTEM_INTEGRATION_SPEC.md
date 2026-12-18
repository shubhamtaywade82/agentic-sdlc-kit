# Ecosystem Integration Specification

> **Superseded in part by ADR-ECO-009 (2026-12-16).** Kept as history. Where this document describes the Kit's `packages/memory` as the memory authority, or `agent-memory-kit` as only a source of algorithms, ADR-ECO-009 replaces it: `agent-memory-kit` owns shared durable memory behind `MemoryPort`; the Kit keeps lifecycle state, task journals, evidence and governance records and decides when memory is used; Nexum consumes memory through an adapter. `packages/memory` was never created.

Status: **Draft for maintainer review.** Not an ADR. Nothing here changes behaviour.
Evidence date: 2026-12-08.
Evidence heads: `agentic-sdlc-kit` `5da957c`, `agent-memory-kit` `8d81914`, `agentic-mods` `ea2769b`, all on branch `ccr-a41122fe-l8ckii`. Read-only shallow clone: `rails-flow-explorer` `b0918d6`.
Governing records: ADR-ECO-001 (ownership), ADR-ECO-002 (CI agent), ADR-ECO-008 (AI execution boundary), ADR-0021 (host protocol), ADR-0025 (memory consolidation), `ecosystem/registry.json`.

## 1. Scope and evidence limits

- **Read and executed in this session:** `agentic-sdlc-kit`, `agent-memory-kit`, `agentic-mods`. `rails-flow-explorer` was cloned read-only, and its tests were not run.
- **Not accessible in this session:** `nexum`, `ci-agent`, `agentic-runtime`, `ollama-sdk`, `ollama-client`, the skill repositories, `npm-release-kit`, `engineering-workflows`. Every claim about them is marked **Unverified** in §3. No requirement in this spec depends on their being correct.
- Each verdict in §3 cites a file and line, or a command result recorded in §8.

## 2. Decisions

1. **Authority.** Keep ADR-ECO-001. `agentic-sdlc-kit` owns lifecycle state, evidence, policy, deterministic verification and completion. No host, mod, runtime or CI job may declare a task complete (ADR-ECO-008, Consequences).
2. **Memory.** _Replaced by ADR-ECO-009 (accepted 2026-12-16)._ `agent-memory-kit` owns shared durable memory behind `MemoryPort`. `agentic-sdlc-kit` decides when memory is used and keeps lifecycle state, the task journal and evidence. Nexum keeps runtime state and consumes memory through an adapter. No second authoritative shared-memory implementation is permitted. The text this replaced made the Kit the single persisted store and `agent-memory-kit` a source of algorithms only.
3. **Distribution.** `agentic-mods` is the Claude Code marketplace and nothing else (ADR-ECO-001). Multi-host instruction generation belongs to `agentic-sdlc-kit` (`kit host install`).
4. **Orchestration.** The question "SDLC Kit or Nexum as orchestrator" is already answered by ADR-ECO-001: Nexum "must not duplicate Kit-owned lifecycle authority for Kit-bound missions." Nexum-side conformance is unverified here.
5. **Sequencing.** No new capability work starts until the P0 blockers in §10 are closed. This accepts the analysis's recommendation to finish contracts before features.

## 3. Verdicts on the external analysis

| #   | Claim                                                                                                | Verdict                          | Evidence                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ---------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Kit is the evidence-gated governance core (TDD, journals, CLI, MCP)                                  | Confirmed                        | `packages/core/src/workflows/next-action.ts:145` (`run.completed` gate); 23 distinct `kit_*` MCP tool names across `packages/cli/src/application/agent-tools/`                                                                                                                                                                                                                         |
| 2   | Claude Code has the direct execution provider                                                        | Confirmed                        | `packages/cli/src/application/agent/providers/claude-code/`                                                                                                                                                                                                                                                                                                                            |
| 3   | Other hosts are first-class                                                                          | **Not confirmed**                | Seven host targets exist (`packages/core/src/host-instructions/targets.ts:17-23`), but they write instruction, rule or skill files. Claude Code is the only host the repo documents with hook interception. Cursor, AGY and CI are documented as Tier C with no hook surface (`docs/HOST_INTEGRATIONS.md` §6). The hook status of Codex, Gemini, OpenCode and Aider is not documented. |
| 4   | Tier C hosts are conformance-tested                                                                  | **Partly**                       | `packages/testing/src/conformance/tier-c.test.ts:41` runs a `fake-driver`. No real host runs the golden trace.                                                                                                                                                                                                                                                                         |
| 5   | Windsurf is supported                                                                                | **Not present**                  | No Windsurf target in `targets.ts`.                                                                                                                                                                                                                                                                                                                                                    |
| 6   | Codex is integrated                                                                                  | **Instructions only**            | `targets.ts:149-150` writes an AGENTS.md block. No execution integration.                                                                                                                                                                                                                                                                                                              |
| 7   | Container isolation is unproven                                                                      | Confirmed                        | Live test is skipped without a daemon (`packages/core/src/execution/execution.test.ts:132`). The allowlist is not enforced by argv (`docs/security/EXECUTION-ISOLATION.md`). Flags are built in `packages/core/src/execution/container-argv.ts:35-38`.                                                                                                                                 |
| 8   | Two memory models; migration incomplete                                                              | Confirmed, with one correction   | `EngineeringMemoryEntry` now has consumers: core (`engineering-store.ts`, `namespace-store.ts`, `bundle.ts`, `candidates.ts`, `export.ts`) and CLI (`memory-engineering.ts`, `learning.ts`). ADR-0025 still says "No core or CLI consumer yet" and is still **Proposed**.                                                                                                              |
| 9   | Verification needs Verified / Partial / Failed / Unavailable / Human-approval states                 | **Partly present, inconsistent** | Three enums exist: `CheckStatus` = passed, failed, skipped, blocked (`packages/contracts/src/verification/report.ts`); `StrengthStatus` = passed, failed, incomplete (`strength.ts`); report status = passed, failed, blocked. There is no "partially verified" state and no "human approval required" completion state.                                                               |
| 10  | A passing run can hide unexecuted relevant tests                                                     | **Confirmed in code and test**   | `rollupReportStatus` returns `passed` for `[passed, skipped]`. Only all-skipped becomes `blocked`. Pinned by `packages/contracts/src/verification/report.test.ts:72`.                                                                                                                                                                                                                  |
| 11  | Memory: progressive retrieval, RRF, FTS5, optional Ollama                                            | Confirmed                        | `agent-memory-kit/src/mcp/server.ts` (`mem_index`, `mem_search`, `mem_get`, `mem_stats`); RRF k=60 at `src/core/memory-service.ts:27,150-177`; FTS5 at `src/storage/sqlite-store.ts:54`                                                                                                                                                                                                |
| 12  | Memory prototype defects F1–F4                                                                       | **Fixed in source**              | F1: prompts redacted (`memory-service.ts:47`). F2: AWS, Google, URL-credential and JWT patterns in `redaction.ts`. F3: per-session summary. F4: MCP scope from configuration (`mcp/server.ts:47-49`). F6: `PRAGMA user_version` migrations (`sqlite-store.ts:18`). F5: recalled memory framed as untrusted evidence. Test coverage per finding was not audited.                        |
| 13  | Memory defects still open                                                                            | Confirmed                        | F8: every vector in the project is loaded and scored per query (`sqlite-store.ts:288-292`, `memory-service.ts:158`). F15: identity defaults to working directory (`claude-code-hook.ts`, `cli.ts:75`). Retention and export missing; auth absent (`docs/INTEGRATION.md` §1).                                                                                                           |
| 14  | Memory kit not on npm                                                                                | Confirmed                        | `npm view @shubhamtaywade82/agent-memory-kit version` returns 404.                                                                                                                                                                                                                                                                                                                     |
| 15  | Kit CLI on npm                                                                                       | Confirmed (not in analysis)      | `npm view @agentic-sdlc-kit/cli version` returns `1.18.0`, which matches `packages/cli/package.json`.                                                                                                                                                                                                                                                                                  |
| 16  | Memory integration boundary `packages/memory`                                                        | **Specified, not built**         | `packages/memory` does not exist. `agent-memory-kit/docs/INTEGRATION.md` cites ADR-0031, which is not in `docs/adr/`.                                                                                                                                                                                                                                                                  |
| 17  | Node floor                                                                                           | **Conflict**                     | Root `package.json` engines `>=22`. `AGENTS.md:8` says `>= 20.11.0`. Memory kit: `>=22.16.0`.                                                                                                                                                                                                                                                                                          |
| 18  | Claude Code version                                                                                  | **Conflict**                     | CI pins `2.1.319` (`.github/workflows/ci.yml:113,327`). Mods registry says `2.1.332` (`agentic-mods/registry/compatibility.json`). Mods README says `2.1.330` or later. Declarations verified on `2.1.329` (`docs/HOST_INTEGRATIONS.md`).                                                                                                                                              |
| 19  | Mods distribute the SDLC to other assistants                                                         | **Not true today**               | `agentic-mods` ships only as Claude Code plugins (`claude plugin marketplace add`). Its README states mods "are not sandboxed."                                                                                                                                                                                                                                                        |
| 20  | Mods bundle Rails support                                                                            | Confirmed (not in analysis)      | `agentic-mods/presets/rails.json` includes `rfe-explorer`.                                                                                                                                                                                                                                                                                                                             |
| 21  | Kit still ships a private CI agent                                                                   | Confirmed (not in analysis)      | `tools/ci-agent` exists. ADR-ECO-002 says it is removed at CI-007, after parity.                                                                                                                                                                                                                                                                                                       |
| 22  | RFE envelope (`evidence`, `unverifiedNotes`)                                                         | **Confirmed** (RFE side)         | `packages/cli/src/application/code-intelligence/rfe-bridge.ts:84-89` reads both keys. RFE emits them: `rails-flow-explorer/packages/mcp-server/src/toolHelpers.ts:43-44,67-75` (`schemaVersion`, `evidence`, `unverifiedNotes`).                                                                                                                                                       |
| 23  | "Deterministic verification"                                                                         | **Not currently held**           | `pnpm run verify` failed once at HEAD `5da957c`. See §8.                                                                                                                                                                                                                                                                                                                               |
| 24  | RFE tool surface: 12 `rfe_*` tools                                                                   | Confirmed                        | 12 distinct `rfe_*` names in `rails-flow-explorer/packages/mcp-server`                                                                                                                                                                                                                                                                                                                 |
| 25  | RFE graph completeness metadata (files scanned or excluded, dynamic constructs, completeness status) | **Missing**                      | No structured fields. Limits are free-text strings, such as `packages/core-services/src/impactVerification.ts:39` and `changedImpact.ts:69`, which surface as `unverifiedNotes`.                                                                                                                                                                                                       |
| 26  | RFE edge evidence and runtime data                                                                   | **Partly**                       | Edges carry `explicit`, `inferred` or `observed` confidence. `observed` is reserved for runtime telemetry and has no producer (`docs/graph-schema.md:9`) (`packages/mcp-adapters/src/railsAiContext/traceParser.ts:57`). A boot failure falls back to static analysis and is labelled. No separate runtime evidence provider.                                                          |
| 27  | RFE Node requirement                                                                                 | Confirmed                        | `rails-flow-explorer/package.json` engines `node >=24.0.0`. CI runs Node 24. Not run here: the sandbox has Node 22.                                                                                                                                                                                                                                                                    |

**Unverified (out-of-scope repositories):** Nexum's 2.0.0 feature list, `ci-agent` capabilities, the skill and SDK repositories, and `agentic-runtime`. RFE's tool count, envelope, Node requirement and graph-limit claims were checked in the read-only clone (rows 24-27). RFE's test suite was not run. None of the remaining claims are asserted here.

## 4. Ownership matrix

ADR-ECO-001 is the rule. This table records what each repository actually holds today.

| Capability                                                       | Owner                                                                                                            | Must not                                         | Current state                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| Lifecycle, TDD phases, evidence, completion                      | `agentic-sdlc-kit`                                                                                               | Any host, mod or runtime self-asserting success  | Implemented. Gate is flaky (INV-6).                        |
| Shared durable memory (storage, retrieval, `MemoryPort` adapter) | `agent-memory-kit` (ADR-ECO-009)                                                                                 | A second authoritative store in the Kit or Nexum | Integration not built. MEM-018 and MEM-019 open.           |
| Legacy engineering memory (`EngineeringMemoryEntry`)             | `agentic-sdlc-kit`, until migration (ADR-ECO-009)                                                                | Become a second shared-memory authority          | Readable for one release under ADR-0025/ADR-0031 fallback. |
| Claude Code marketplace and mod UX                               | `agentic-mods`                                                                                                   | Define lifecycle state; mods call the Kit CLI    | Implemented. Claude-only. Unsandboxed.                     |
| Multi-host instruction generation                                | `agentic-sdlc-kit` (`kit host install`)                                                                          | Silent overwrite of user-edited files            | Seven targets. One host documented with hook interception. |
| Container execution                                              | `agentic-sdlc-kit` (`packages/core/src/execution`)                                                               | Claims of a sandbox                              | Argv built and unit-tested. Live path unproven.            |
| PR review and CI diagnosis                                       | `ci-agent` (out of scope)                                                                                        | A Kit-local copy after CI-007                    | Kit still has `tools/ci-agent`.                            |
| Rails impact analysis                                            | `rails-flow-explorer` (read-only clone checked; no push access), consumed via the Kit's code-intelligence bridge | Interpreting partial graphs as complete          | Bridge consumes `evidence` and `unverifiedNotes`.          |

## 5. Invariants

- **INV-1 One completion authority.** Completion is computed by `agentic-sdlc-kit` from recorded evidence. Hosts request transitions. They never assert them.
- **INV-2 Fail-closed rollup.** A report containing any required check that was skipped cannot be `passed`. Current code violates this (§3 row 10). The fix needs a RED test first, and the expectation at `report.test.ts:72` changes with it.
- **INV-3 One completion vocabulary.** `CheckStatus`, `StrengthStatus`, report status and the evidence record use one vocabulary with these completion states: `verified`, `partially_verified`, `verification_failed`, `verification_unavailable`, `human_approval_required`. Mapping from the existing enums:
  - all required checks `passed` → `verified`
  - any required check `skipped` → `partially_verified` (never `verified`)
  - `failed` or strength `failed` → `verification_failed`
  - `blocked` or strength `incomplete` → `verification_unavailable`
  - gated by `sdlc-guard` or a `needs_approval` verdict → `human_approval_required`
  - Only `verified` may be reported as task completion.
- **INV-4 Memory is evidence, never policy.** A memory may propose an `EngineeringRule`. Only a reviewed Git change activates it (ADR-0025 §4). Retrieved memory always carries the untrusted-evidence framing (memory kit F5).
- **INV-5 One store, with drift control.** The port (INTEGRATION §3, option A) is acceptable only with a shared fixture corpus for redaction, query normalisation and RRF, run in both repositories on every change. That corpus does not exist yet.
- **INV-6 Deterministic gate.** `pnpm run verify` must pass on N consecutive runs at the same HEAD before feature work resumes. A failure is root-caused, not retried. The gateway flake (§8) is an open root-cause item.
- **INV-7 Claims proportional to proof.** No "sandbox" claim until live Docker and Podman tests run. No allowlist claim until network policy is enforced. No mod is described as sandboxed.
- **INV-8 Parity claimed per host, after a live run.** Tier C conformance runs against each real host adapter in CI, not only the fake driver.
- **INV-9 One pin per contract.** The Node floor and the Claude Code version are each declared in one place. Every other file references it.

## 6. Contracts

### 6.1 Evidence record

| Field                                                                                                            | Status      | Source                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Requirement ID and acceptance criteria                                                                           | Exists      | Feature spec                                                                                                                                           |
| Repository and commit SHA (40-hex)                                                                               | Partial     | `VerificationReport.commitSha` is optional in the schema (`report.ts`). The evidence record must make it required.                                     |
| Changed files                                                                                                    | Exists      | Git diff                                                                                                                                               |
| Verification report: runId, status, checks with command and exit code                                            | Partial     | `report.ts`. Command and exit code per check are not confirmed here.                                                                                   |
| Strength result                                                                                                  | Exists      | `strength.ts`                                                                                                                                          |
| Code-intelligence snapshot: revision, files scanned, files excluded, unresolved dependencies, dynamic constructs | Partial     | `provider.ts:75-84,131,147`. `CallerVerificationStatus` is `ok`, `unavailable`, `failed`, `skipped`. Scan coverage and dynamic constructs are missing. |
| Unverified risks                                                                                                 | Exists      | `provider.ts:131,147`                                                                                                                                  |
| Journal verification                                                                                             | Exists      | `kit journal <id> --verify`                                                                                                                            |
| Approvals                                                                                                        | Exists      | Tool broker `approvalDigest` (`tool-policy.ts`)                                                                                                        |
| **Completion state (INV-3)**                                                                                     | **Missing** | Must be added                                                                                                                                          |
| CI run reference                                                                                                 | **Missing** | Must be added                                                                                                                                          |
| Reproduction transcript (command, exit code, output digest)                                                      | **Missing** | Must be added                                                                                                                                          |

### 6.2 Memory

- Canonical type: `EngineeringMemoryEntry` (`packages/contracts/src/learning/engineering-memory.ts`).
- Migration follows ADR-0025 §3. The converter writes a new file and keeps the original. Nothing is rewritten in place.
- Vectors carry model and dimension (memory kit schema v3). Search compares only vectors with the query's model and dimension. Pre-v3 vectors need re-embedding.
- Retrieval order: scope and tag filters, then keyword, then vector, fused by RRF (k=60), then progressive index, search, get.

### 6.3 MCP tool contracts

- **Kit server** (`agentic-sdlc-kit`): 23 distinct tool names. Workflow: `kit_next`, `kit_phase`, `kit_status`, `kit_verification_status`. Rules and learning: `kit_rules_resolve`, `kit_rules_explain`, `kit_rules_evaluate`, `kit_learning_record`, `kit_project_context`, `kit_patterns_search`, `kit_adr_search`. Code intelligence: ten `kit_code_*` tools (`health`, `search`, `graph`, `symbol`, `source`, `path`, `impact`, `changed_impact`, `explain`, `context`). External MCP broker: `kit_external_list`, `kit_external_call`. No version is declared per tool and no contract test pins the names. Required: frozen names and input schemas, with a contract test.
- **Memory server** (standalone only): `mem_index`, `mem_search`, `mem_get`, `mem_stats`. Not deployed inside the Kit (`INTEGRATION.md` §4).

### 6.4 Install and upgrade

| Component               | Install                                                                            | Upgrade                                                                             | Gap                         |
| ----------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------- |
| Kit                     | `npm i -g @agentic-sdlc-kit/cli` (1.18.0), `kit doctor`, `kit host install <host>` | Re-run `kit host install`. User-edited files are not overwritten without `--force`. | No cross-repo upgrade path. |
| Memory kit (standalone) | Build tarball, install from path (`INTEGRATION.md` §1)                             | Pin tarball version                                                                 | Not on npm. Name is scoped. |
| Mods                    | `claude plugin marketplace add shubhamtaywade82/agentic-mods`                      | `claude plugin marketplace update`                                                  | Claude Code only.           |

## 7. Compatibility matrix

| Component                   | Declared                                                                                   | Verified here                                                             | Status                             |
| --------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ---------------------------------- |
| Kit Node                    | root engines `>=22`; `AGENTS.md` `>= 20.11.0`                                              | Node 22.23.5                                                              | **Conflict.** Single-source it.    |
| Kit pnpm                    | `packageManager` `pnpm@12.21.0`                                                            | `pnpm install` used 12.21.0                                               | OK                                 |
| Kit CI Node                 | `node-version: '22'` in most `.github/workflows/ci.yml` jobs; one job uses a `matrix.node` | Not run                                                                   | OK. Matrix values not checked.     |
| Memory kit Node             | `>=22.16.0`                                                                                | 22.23.5, 39/39 pass                                                       | OK                                 |
| Memory kit SQLite           | `node:sqlite`, experimental, emits a warning                                               | Ran on 22.23.5                                                            | Driver choice open (PROGRESS DR-1) |
| Claude Code                 | CI `2.1.319`; mods registry `2.1.332`; mods README `2.1.330+`; declarations `2.1.329`      | Not run                                                                   | **Conflict.** Four values.         |
| npm `@agentic-sdlc-kit/*`   | `cli` 1.18.0 published                                                                     | `npm view`                                                                | OK                                 |
| npm memory kit              | Not published (by design, `INTEGRATION.md` §1)                                             | 404                                                                       | Decision pending                   |
| RFE (`rails-flow-explorer`) | 12 tools; envelope; Node `>=24`                                                            | Read-only clone `b0918d6`. Checked by grep and file reads. Tests not run. | **Partly verified**                |
| Nexum, ci-agent             | External claims only                                                                       | —                                                                         | **Unverified**                     |

## 8. Verification evidence (2026-12-08)

| Command                                                                                                | Where                                        | Result                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci && npm test`                                                                                   | `agent-memory-kit` @ `8d81914`, Node 22.23.5 | Exit 0. 39 pass, 0 fail, 0 skipped.                                                                                                                                               |
| `pnpm install --frozen-lockfile`                                                                       | `agentic-sdlc-kit` @ `5da957c`               | Installed, pnpm 12.21.0                                                                                                                                                           |
| `pnpm --filter @agentic-sdlc-kit/contracts exec vitest run src/verification`                           | same                                         | 29 of 29 pass, 2 files                                                                                                                                                            |
| `pnpm run verify` (run 1)                                                                              | same                                         | Stages `check:architecture`, `milestones:check`, `build`, `lint`, `typecheck` passed. `test` failed: `packages/cli`, 1 failed, 653 passed, 3 skipped. `test:tooling` did not run. |
| `pnpm exec vitest run src/application/agent/gateway.test.ts` (3 runs)                                  | `packages/cli`                               | 25 of 25 pass on each run                                                                                                                                                         |
| `pnpm exec vitest run` (full CLI suite, 2 runs)                                                        | `packages/cli`                               | 654 pass, 3 skipped on both runs                                                                                                                                                  |
| `npm view @agentic-sdlc-kit/cli version`                                                               | npm registry                                 | `1.18.0`                                                                                                                                                                          |
| `npm view @shubhamtaywade82/agent-memory-kit version`                                                  | npm registry                                 | 404                                                                                                                                                                               |
| `grep` and file reads of `rails-flow-explorer` @ `b0918d6` (tools, envelope, engines, CI Node, limits) | read-only shallow clone                      | Checked. RFE test suite not run: it needs Node 24 and this sandbox has 22.                                                                                                        |

**Failing test:** `AgentGateway cancel of an execution that is not yet persisted or started`, `gateway.test.ts:574`. The assertion is `provider.started` has length 0, and the actual length was 1.

**Mechanism (probable root cause, inferred from code, not reproduced).**

1. `AgentGateway.start()` registers its `AbortController` in `inFlight` synchronously (`packages/cli/src/application/agent/gateway.ts:143`).
2. It awaits `provider.capabilities()`, then persists the record (step 5). Persistence is an atomic write and rename (`execution-store.ts:107-108`).
3. It checks the abort signal after that persist (step 6, around `gateway.ts:208`), and only then calls `provider.start`.
4. `cancel()` first awaits `loadExecution`, a file read (`execution-store.ts:118`, called at `gateway.ts:270`). Only after that read does it abort the controller (`cancelUnsaved`, around `gateway.ts:281-290`).

The abort is therefore not synchronous with the `cancel()` call. The test releases the capabilities gate immediately after calling `cancel()`, without awaiting it. If start's persist completes before cancel's read resolves and aborts, `provider.start` runs with a live signal. Under parallel load, file-I/O ordering can flip. That matches the observed `provider.started` length of 1. The sequence was not reproduced with a deterministic harness.

**Fix candidate (not applied).** Abort synchronously at the top of `cancel()`, before any `await`. Re-check the signal immediately before `provider.start`. Add a deterministic test that delays `loadExecution` to force this ordering. This is a cancel-window defect, and it affects any kill-switch-style cancel. The fix changes behaviour, so it needs a RED test first.

**Baseline.** `PROGRESS.md` records `pnpm run verify` exit 0 at commit `77db561`. That baseline predates the current HEAD. It does not establish the current HEAD's state.

## 9. Maintainer decisions required

| ID  | Decision                                                                                                              | Source                                    |
| --- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| D-1 | Accept ADR-0025 (status Proposed)                                                                                     | ADR-0025                                  |
| D-2 | Embeddings: ADR-0025 §5 excludes them, but the memory kit uses them. Amend ADR-0025 or drop embeddings from the port. | PROGRESS DR-2                             |
| D-3 | Canonical scope identity (`scopeId` `"project"` vs stable project ID)                                                 | PROGRESS DR-4                             |
| D-4 | Package boundary and CLI allow-list changes                                                                           | PROGRESS DR-5                             |
| D-5 | Memory dependency: port with provenance (A) or versioned npm dependency (B)                                           | `agent-memory-kit/docs/INTEGRATION.md` §3 |
| D-6 | Publish the memory kit to npm, or declare the Kit the only consumer                                                   | `INTEGRATION.md` §1                       |
| D-7 | Node floor: confirm 22 and correct `AGENTS.md`                                                                        | §7                                        |
| D-8 | Claude Code pin: choose one version for CI, mods and docs                                                             | §7                                        |
| D-9 | Whether ADR-0031 is to be written, or the memory doc's reference removed                                              | §3 row 16                                 |

## 10. Blockers and GO / NO-GO

| #   | Criterion                                                                                       | Now                                                           |
| --- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| G1  | `pnpm run verify` passes on 3 consecutive runs at one HEAD                                      | **NO.** One failure in three full runs (§8).                  |
| G2  | Rollup fails closed on skipped required checks (INV-2)                                          | **NO.** `passed + skipped` → `passed`.                        |
| G3  | One completion vocabulary, including `partially_verified` and `human_approval_required` (INV-3) | **NO**                                                        |
| G4  | Live container tests pass on Docker and on Podman                                               | **NO.** Skipped, no daemon.                                   |
| G5  | Allowlist enforced, or every user-facing doc states it is not a boundary                        | **PARTIAL.** Isolation doc states it. Other docs not audited. |
| G6  | Tier C conformance runs against each real host adapter (INV-8)                                  | **NO.** Fake driver only.                                     |
| G7  | ADR-0025 accepted; migration converter tested; `MemoryEntry` writes stopped                     | **NO**                                                        |
| G8  | Memory port in the Kit, with shared fixture corpus in both repos (INV-5)                        | **NO.** `packages/memory` absent.                             |
| G9  | ADR-0031 exists or its references are removed                                                   | **NO**                                                        |
| G10 | Node floor single-sourced (INV-9)                                                               | **NO**                                                        |
| G11 | Claude Code version single-sourced (INV-9)                                                      | **NO**                                                        |
| G12 | Memory F8 (vector scan), F15 (identity), retention and export, auth boundary                    | **NO**                                                        |
| G13 | Memory kit publication decision (D-6)                                                           | **OPEN**                                                      |
| G14 | `tools/ci-agent` removed per ECO-002 CI-007                                                     | **NO**                                                        |
| G15 | Evidence record has completion state, CI reference and reproduction transcript (§6.1)           | **NO**                                                        |

Only when G1–G3 and G10–G11 are GO does any further feature work start.

## 11. Phases

- **P0 (blocks everything):** root-cause the gateway flake (G1). Flip the rollup expectation behind a RED test (G2). Single-source the Node floor and the Claude Code pin (G10, G11).
- **P1:** completion vocabulary (G3). Maintainer decisions D-1 to D-9.
- **P2:** live Docker and Podman CI job (G4). Network policy or documentation fix (G5). Tier C run against real adapters (G6).
- **P3:** memory port, fixture corpus, memory F8, F15, retention (G8, G12).
- **P4:** ECO-002 migration (G14), in coordination with the out-of-scope `ci-agent` repository.

## 12. Acceptance tests

Each test must fail before its fix and pass after it.

| ID  | Test                                                                                                            | Current result                                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A-1 | `report.test.ts`: `[passed, skipped]` → not `passed`                                                            | No test asserts the required behaviour. The test at `report.test.ts:72` asserts the opposite, so it changes as part of the fix. |
| A-2 | `pnpm run verify` × 3 at one HEAD                                                                               | Fails 1 of 3 full runs                                                                                                          |
| A-3 | Container live test on Docker and Podman, without skip                                                          | Skipped                                                                                                                         |
| A-4 | Tier C golden trace against each real host adapter                                                              | Not implemented                                                                                                                 |
| A-5 | Shared fixture corpus runs in both repositories                                                                 | Not implemented                                                                                                                 |
| A-6 | Node floor check fails if root engines and `AGENTS.md` disagree                                                 | Would fail today                                                                                                                |
| A-7 | Claude Code pin check fails if CI and mods registry disagree                                                    | Would fail today                                                                                                                |
| A-8 | Memory migration: round-trip `MemoryEntry` → `EngineeringMemoryEntry` loses no field without an explicit report | Not implemented                                                                                                                 |

## 13. Reconciliation with ADR-ECO-009 (2026-12-18)

This section records what changed after the 2026-12-08 evidence date. The verdict tables in §3, §8 and §10 are kept as they were observed on that date.

- §2 decision 2 and the two memory rows in §4 now follow ADR-ECO-009. The earlier text made the Kit the single persisted store and ported `agent-memory-kit` algorithms into it.
- D-5 (port with provenance, or versioned dependency): porting the algorithms into the Kit is ruled out, because ADR-ECO-009 makes `agent-memory-kit` responsible for storage, retrieval and the adapter. How the Kit and Nexum take the package (npm or pinned tarball) is still open, and is tracked as D-6.
- D-9 and G9: `docs/adr/ADR-0031-project-agent-memory-plane.md` now exists. ADR-ECO-009 supersedes its sections 1, 2 and 4.
- G8 and P3: the memory port belongs to `agent-memory-kit` (`MemoryPort` / `AgentMemoryPort`), not to a Kit `packages/memory`. Readiness is gated on MEM-018 and MEM-019 (`agent-memory-kit` `docs/SECURITY_EVIDENCE_MATRIX.md`).
- §6.2: `EngineeringMemoryEntry` remains the Kit's legacy record, readable for one release under the ADR-0025 and ADR-0031 fallback rules.
- Identifier note: in this document ECO-002 means ADR-ECO-002, the CI agent consolidation (G14, P4). It is not the Nexum completion gate that later reviews call ECO-002.
