# BUG-008: Human-path CLI tests must not inherit a declared host from the environment

## Overview

Seven tests in two CLI test files fail whenever `KIT_HOST` is set in the surrounding environment. The tests model a human-only decision but the command reads the live process environment, so a host declared for the session turns the simulated human into a declared agent, and the command refuses it with exit 3.

## Problem

Expected: the result of these tests does not depend on the surrounding environment. `KIT_HOST=<host> kit verify` passes the same tests as `kit verify`.

Actual: with `KIT_HOST` set, `packages/cli/src/commands/elicit.test.ts` fails 6 of its 17 tests and `packages/cli/src/commands/review.test.ts` fails 1 of its 4. Each fails on an assertion: exit 3 is returned where 0 or 1 is expected.

Root cause:

- `resolveDeclaredActor(argv, env = process.env)` reads the live environment when no env is passed (`packages/cli/src/application/human-only.ts:25-35`).
- The two suites build their command contexts in process (`elicit.test.ts:8-21`, `review.test.ts:20-38`) and have no step that removes an inherited host.
- The sibling suites that test human-only commands already remove it (`accept-changes.test.ts:42-44`, `tune.test.ts:23-25`, `lesson.test.ts:35-37`).

The behavior of the commands is correct and does not change: an invocation declared as an agent host must be refused for a human-only decision (ADR-0021).

## Scope

### In Scope

- Remove any `KIT_HOST` inherited from the environment before each test in `elicit.test.ts` and `review.test.ts`.
- Check the fix with the variable set to more than one host name.

### Out of Scope

- Any change to `resolveDeclaredActor`, `HUMAN_ONLY_REGISTRY` or a command.
- A package-wide test setup that clears the variable for every CLI test file.
- Tests in packages other than `packages/cli`.

## Reuse Decisions

| Capability                                    | Decision | Evidence                                                                                               |
| --------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| Actor resolution from argv and environment    | reuse    | `packages/cli/src/application/human-only.ts:25-35`                                                     |
| Removing the declared host between tests      | reuse    | `packages/cli/src/commands/accept-changes.test.ts:42-44`, `tune.test.ts:23-25`, `lesson.test.ts:35-37` |
| In-process command contexts in the two suites | reuse    | `packages/cli/src/commands/elicit.test.ts:8-21`, `review.test.ts:20-38`                                |

## Functional Requirements

- FR-001: Before each test in the two suites, a `KIT_HOST` inherited from the environment is removed, so an invocation without `--host` is a human.
- FR-002: A test that needs a declared agent supplies it with `--host` in its arguments. No test in the two suites relies on the environment to declare a host.

## Non-Functional Requirements

- NFR-001: Only the two test files change. No file under `src/` outside them changes, and no new file is added.

## Acceptance Criteria

- ACC-001: With `KIT_HOST=opencode` set in the environment, `elicit.test.ts` and `review.test.ts` pass in full (21 tests).
- ACC-002: With `KIT_HOST=claude-code` set in the environment, the same two files pass in full.
- ACC-003: With the variable unset, the same two files pass in full.
- ACC-004: With the variable set, the tests that assert a declared agent is refused still pass: they declare the host with `--host` and are refused.

## Edge Cases

- A developer shell that exports `KIT_HOST` permanently.
- A host plugin that exports `KIT_HOST` for every process it starts, including the test runner.

## Dependencies

- None.

## Risks

- RISK-001 (low): A future test in these two files cannot inherit a declared host from the environment. It must pass `--host`, as the existing agent tests do.

## Open Questions

- Q-001: None that blocks this fix. The scope is decided: the two suites change and nothing else. Whether a package-wide test setup should clear the variable for every CLI test file is a decision for the maintainers and is recorded under Out of Scope. (resolved)
