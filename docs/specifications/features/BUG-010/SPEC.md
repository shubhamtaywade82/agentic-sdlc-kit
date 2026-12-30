# BUG-010: Remove duplicate plugin-name prefixes from secret-guard and model-router ui.log lines

## Overview

Claude Code already prepends `∷ <plugin-name>: ` to every `$.ui.log()` entry emitted by a plugin. Both `secret-guard` and `model-router` still prepend their own plugin name inside every `$.ui.log()` string, producing doubled lines such as `∷ secret-guard: secret-guard: ...` and `∷ model-router: model-router: ...`.

## Problem

Expected:

- `secret-guard` `$.ui.log()` entries omit the leading `secret-guard: ` prefix (returning `{ deny: ... }` strings to the model remain unchanged).
- `model-router` `$.ui.log()` entries omit the leading `model-router: ` prefix.

Actual:

- `plugins/secret-guard/hooks/register.ts:67,79,85,94,154,163,170,197,199,201,237,270` all prepend `secret-guard: ` inside `$.ui.log()`.
- `plugins/model-router/hooks/register.ts:85,86,106,113,117` all prepend `model-router: ` inside `$.ui.log()`.

## Scope

### In Scope

- Remove the leading `secret-guard: ` prefix from all 12 `$.ui.log()` calls in `plugins/secret-guard/hooks/register.ts`.
- Remove the leading `model-router: ` prefix from all 5 `$.ui.log()` strings in `plugins/model-router/hooks/register.ts`.
- Update `plugins/model-router/tests/register.test.ts` assertions to match the unprefixed log lines and add a regression check that `secret-guard` `$.ui.log()` calls do not start with `secret-guard:`.

### Out of Scope

- Changing `{ deny: ... }` return values, policy verdicts, or `sdlc-guard` (already updated in `BUG-009`).
- Changing `secret-guard` scanning/redaction behavior or `model-router` routing/dedup logic.

## Reuse Decisions

| Capability                         | Decision | Evidence                                                     |
| ---------------------------------- | -------- | ------------------------------------------------------------ |
| `secret-guard` UI log emissions    | extend   | `plugins/secret-guard/hooks/register.ts:67-270`              |
| `model-router` UI log emissions    | extend   | `plugins/model-router/hooks/register.ts:85-117`              |
| Existing MockRuntime plugin suites | reuse    | `plugins/model-router/tests/register.test.ts`, `plugins/secret-guard/tests/register.test.ts` |

## Functional Requirements

- FR-001: Every `$.ui.log()` message emitted by `secret-guard` omits the leading `secret-guard: ` prefix.
- FR-002: Every `$.ui.log()` message emitted by `model-router` omits the leading `model-router: ` prefix.
- FR-003: All `{ deny }` return values and routing/redaction behavior remain unchanged.

## Non-Functional Requirements

- NFR-001: Do not add new files outside `docs/specifications/features/BUG-010/` and `docs/plans/BUG-010/`.

## Acceptance Criteria

- ACC-001: `secret-guard` `$.ui.log()` calls omit the `secret-guard: ` prefix while `{ deny }` messages still retain `secret-guard: `.
- ACC-002: `model-router` `$.ui.log()` calls omit the `model-router: ` prefix and all `model-router` tests pass.
- ACC-003: `plugins/secret-guard` and `plugins/model-router` tests, typecheck, and plugin version checks pass.

## Edge Cases

- Resumed subagent runs in `model-router` must still emit zero log lines (`expect(runtime.getLogs()).toEqual([])`).

## Dependencies

- Builds on `BUG-009` (`fix/plugin-log-noise` / PR #635).

## Risks

- RISK-001 (low): Any external caller matching `model-router: ` inside `$.ui.log()` strings would need to match the unprefixed message (`suggest`, `apply`, etc.).
