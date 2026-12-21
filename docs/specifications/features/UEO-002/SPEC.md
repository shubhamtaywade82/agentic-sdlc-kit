# UEO-002: Make the AE-01 fixture runnable

## Overview

The first-stage audit (D0) requires runnable fixtures. The AE-01 fixture manifest exists but states that no harness loads it. This change adds the harness: a test that loads the manifest, checks its shape, and runs the read-only explanation scenario against a small repository.

Relates to the first developer scenario in #374.

## Problem

Expected: the fixture manifest at `fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml` can be loaded and executed by a test, and the test produces a result.

Actual: the manifest sets `runnable: false` and records that no harness loads it. Nothing in the repository reads it.

## Scope

### In Scope

- A zod schema for the fixture manifest.
- A test that loads the manifest, validates it, sets up a repository and an explanation, and runs the no-change check and the citation check.
- Updating the manifest so that it states it is runnable and names the harness.
- A record of the result.

### Out of Scope

- Producing the explanation. The test writes a fixed explanation.
- Running the scenario against a real repository. The test uses a temporary one.
- Any change to the checks themselves.
- Any change to a file in `packages/contracts`.

## Actors

| Actor | Role |
| --- | --- |
| Harness | Loads the manifest, sets up the repository, runs the checks |
| Kit | Runs the checks and reports the result |
| Developer | Reads the result and decides whether the scenario is acceptable |

## Reuse Decisions

| Capability | Decision | Evidence |
| --- | --- | --- |
| Loading a YAML fixture in a test | reuse | `packages/core/src/work/route.test.ts:41` |
| Running Git with a timeout and an output cap | reuse | `packages/core/src/verification/process-run.ts` (`runToSettlement`), as used by `packages/core/src/work/tree-digest.ts` |
| The no-change check | reuse | `packages/core/src/work/tree-digest.ts` (`recordTreeDigest`, `diffTreeDigests`) |
| The citation check | reuse | `packages/core/src/work/citations.ts` (`findSourceReferences`, `checkSourceReferences`) |
| Repository-relative path rule | reuse | `packages/contracts/src/constitution/rule.ts:54-58` (`isRepoRelativePath`) |

## Functional Requirements

- FR-001: The harness loads the fixture manifest from `fixtures/universal-engineering-orchestration/ae01-explanation/fixture.yaml`.
- FR-002: The harness validates the manifest against a schema that requires the fields defined in section 8.2 of the Acceptance and Evaluation Plan.
- FR-003: The harness sets up a Git repository with a traceable multi-file behavior.
- FR-004: The harness writes an explanation outside the repository, with at least one source reference.
- FR-005: The harness runs the no-change check and asserts it passes.
- FR-006: The harness runs the citation check and asserts it passes.
- FR-007: The harness confirms that all 14 assertions in the manifest are `not_run`.

## Non-Functional Requirements

- NFR-001: No file in `packages/contracts` changes.
- NFR-002: Each new function stays within 30 lines, each new file within 300 lines and each function within 4 parameters, as the repository standard requires.
- NFR-003: The harness creates and removes its own temporary directories.

## Acceptance Criteria

- ACC-001: The harness loads the fixture manifest and validates it without error.
- ACC-002: The harness sets up a repository and runs the no-change check, which passes.
- ACC-003: The harness runs the citation check on an explanation with valid references, which passes.
- ACC-004: The harness confirms that all 14 assertions in the manifest are `not_run`.
- ACC-005: The harness creates and removes its own temporary directories.

## Edge Cases

- The fixture manifest is moved or renamed: the harness fails to load it, which is the correct result.
- The fixture manifest is missing a required field: the harness fails validation.

## Dependencies

- `kit work readonly start` and `kit work readonly verify` from pull request #399.
- `findSourceReferences` and `checkSourceReferences` from `packages/core/src/work/citations.ts`.
- `recordTreeDigest` and `diffTreeDigests` from `packages/core/src/work/tree-digest.ts`.

## Risks

- RISK-001 (low): The harness tests the checks, not the full scenario. The fixture's other assertions remain unexercised.

## Open Questions

- Q-001: None that block this change. The manifest schema and the test steps are specified above. (resolved)
