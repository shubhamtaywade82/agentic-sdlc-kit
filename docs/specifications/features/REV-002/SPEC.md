# REV-002: Deterministic Review Scanners, Structural Checks, and Constitution Rules

## Overview

Add deterministic code-review scanner adapters, JSON-to-`ReviewFinding` parsers, structural diff checks, and curated Ruby/Rails constitution seed rules so `collect` produces verifiable, fail-closed findings before any LLM reasoning runs.

## Problem

`packages/cli/src/application/rule-adapters/linter.ts` only supports `eslint`, `ruff`, `rubocop`, and `golangci-lint` for constitution checks, and the kit has no scanner runner that turns `rubocop`, `brakeman`, `bundler-audit`, `reek`, `verify-change`, or structural migration/lockfile checks into `ReviewFinding[]`.

## Scope

### In Scope
- Extend `LINTER_TOOLS` in `packages/contracts` and `linter.ts` with `brakeman`, `bundler-audit`, and `reek`.
- Implement `scanner-parsers.ts` in `packages/cli` converting tool JSON outputs into `ReviewFinding[]` with path-traversal refusal.
- Implement `structural-checks.ts`, `scanner-runner.ts`, and data-driven `review-presets.json` in `packages/cli`.
- Author and schema-validate curated Ruby/Rails constitution seed rules under `templates/constitution/ruby-rails/`.

### Out of Scope
- `kit review` CLI command, `kit_review_*` MCP tools, and RFE review context pack (covered in `REV-003`).
- Stack pack registry enrichment and external MCP catalog updates (covered in `REV-004`).

## Actors

- HostAgent: invokes review collection and reads deterministic findings
- Developer: configures scanners and reviews constitution rules

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Linter tool registry & process helpers | extend | `packages/contracts/src/constitution/rule.ts:35`, `packages/cli/src/application/rule-adapters/linter.ts:177`, `packages/cli/src/application/rule-adapters/process.ts:17-48` |
| Bounded process runner | reuse | `packages/core/src/verification/process-run.ts` via `runToSettlement` |
| Constitution rule schema & YAML loader | reuse | `packages/contracts/src/constitution/rule.ts:88`, `packages/core/src/constitution/rule-loader.ts` |
| Review finding contracts | reuse | `packages/contracts/src/review/findings.ts` |

## Functional Requirements

- FR-001: Parse `rubocop`, `brakeman`, `bundler-audit`, `reek`, `eslint`, and `verify-change` JSON outputs into validated `ReviewFinding[]`, failing closed on malformed JSON or outside-root file paths.
- FR-002: Run deterministic structural diff checks (lockfile sync, migration vs schema dump sync, test presence alongside source edits, and preset-driven contract skill pointers) and configured scanners with `shell: false`.
- FR-003: Provide schema-valid Ruby/Rails constitution seed rules covering `params.permit!`, raw SQL interpolation, unsafe HTML rendering, dynamic `constantize`/`send`, CSRF bypass, unscoped lookups, migration sync, and callback-skipping bulk writes.

## Non-Functional Requirements

- NFR-001: Preserve `scripts/check-architecture.ts` and `scripts/check-tech-neutrality.ts` (zero new technology tokens in `packages/cli/src/*.ts`).
- NFR-002: Keep all functions <= 30 lines, files <= 300 lines, nesting <= 3 levels, and parameters <= 4.

## Acceptance Criteria

- ACC-001: `brakeman`, `bundler-audit`, and `reek` parse valid JSON fixtures in `linter.ts` and `scanner-parsers.ts`, and reject malformed JSON or `..` traversal paths.
- ACC-002: `scanner-runner.ts` executes injected or real bounded runners without shell interpretation and emits `ScannerRunSummary[]`, `ReviewFinding[]`, and `contractPointers`.
- ACC-003: All YAML files in `templates/constitution/ruby-rails/` parse cleanly through `parseRuleFromYaml` and satisfy `EngineeringRuleSchema`.

## Edge Cases

- Missing optional scanner executables report `skipped` (never `passed`).
- Non-zero exit codes from `rubocop`/`brakeman`/`bundler-audit`/`reek` when findings exist still parse JSON and report findings accurately.

## Dependencies

- `REV-001` review finding contracts.

## Risks

- RISK-001 (low): Tool CLI JSON shapes vary across versions; parsers check required fields strictly and fail closed on unexpected shapes.

## Open Questions

- Q-001: None (resolved)
