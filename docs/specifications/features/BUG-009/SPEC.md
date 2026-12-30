# BUG-009: Eliminate repetitive plugin ui.log noise and duplicate prefixes

## Overview

In Claude Code sessions with `agentic-sdlc-kit` plugins enabled, `model-router` and `sdlc-guard` flood the conversation transcript via `$.ui.log()`, drowning out assistant responses and tool output. `model-router` logs the same hardcoded fallback suggestion on every `turn.step` API round-trip, and `sdlc-guard` echoes approval/refusal lines alongside dialogs while duplicating the `sdlc-guard:` prefix that Claude Code already prepends.

## Problem

Expected:

- `model-router` stays silent when `turn.step` produces the same log message as the previous step (in particular the unchanged `no rule matched; default model + effort` fallback).
- `sdlc-guard` does not echo `approval required`, `user approved`, `user refused`, or `approved by standing grant` lines to `$.ui.log()`, and denial/error log lines do not repeat the `sdlc-guard:` prefix that Claude Code prepends.

Actual:

- `plugins/model-router/hooks/register.ts:81-90` calls `$.ui.log()` unconditionally on every `turn.step`, even though `buildContext('main-turn')` returns a constant baseline context and `DEFAULT_POLICY.suggestOnly` is `true`. Real sessions accumulate hundreds to thousands of identical lines.
- `plugins/sdlc-guard/hooks/register.ts:140,146,149,158,162,167,191,194,196,199,246` logs approval/refusal echoes on every interactive prompt and prepends `sdlc-guard:` to reasons that already begin with `sdlc-guard:` (`policies/decision.ts`, `policies/write-guard.ts`, `policies/key-guard.ts`), producing `∷ sdlc-guard: sdlc-guard: denied — sdlc-guard: ...` in Claude Code.

## Scope

### In Scope

- Deduplicate consecutive identical `turn.step` log messages inside `plugins/model-router/hooks/register.ts` so unchanged fallback/apply decisions log only once per change.
- Remove `$.ui.log()` echo calls for `approval required`, `user approved`, `user refused`, and `approved by standing grant` in `plugins/sdlc-guard/hooks/register.ts`.
- Export `withoutPrefix` from `plugins/sdlc-guard/policies/approval-prompt.ts` and strip the leading `sdlc-guard: ` prefix when logging denials (and omit redundant `sdlc-guard: ` on `token mint failed`) in `plugins/sdlc-guard/hooks/register.ts`.
- Update affected unit tests in `plugins/model-router/tests/register.test.ts` and `plugins/sdlc-guard/tests/`.

### Out of Scope

- Changing `model-router` routing logic, default policy, or `agent.spawn` logging.
- Changing `sdlc-guard` policy verdicts, approval dialogs, or `{ deny: reason }` return strings (which callers and policy tests depend on).
- Changes to `secret-guard` or `adaptive-model-router`.
- Updating cached plugins in `~/.claude/plugins/cache/`.

## Reuse Decisions

| Capability                                       | Decision | Evidence                                                            |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------- |
| Prefix stripping for `sdlc-guard:` reason text   | reuse    | `plugins/sdlc-guard/policies/approval-prompt.ts:47` (`withoutPrefix`) |
| `model-router` `turn.step` streaming hook        | extend   | `plugins/model-router/hooks/register.ts:78-91`                      |
| `sdlc-guard` interactive approval and deny hooks | extend   | `plugins/sdlc-guard/hooks/register.ts:129-255`                      |
| Existing MockRuntime plugin test harnesses       | reuse    | `plugins/model-router/tests/register.test.ts`, `plugins/sdlc-guard/tests/*.test.ts` |

## Functional Requirements

- FR-001: `model-router` tracks the last emitted `turn.step` log string per `register()` call and skips `$.ui.log()` when the next `turn.step` produces the exact same string.
- FR-002: `model-router` logs again when the `turn.step` log string changes (for example, switching from suggest-only fallback to apply mode or changing model/effort).
- FR-003: `sdlc-guard` emits no `$.ui.log()` entries for `approval required`, `user approved`, `user refused`, or `approved by standing grant`.
- FR-004: `sdlc-guard` continues to emit `$.ui.log()` entries for denials and token mint failures, without repeating the `sdlc-guard: ` prefix inside the message.

## Non-Functional Requirements

- NFR-001: Keep policy decision strings (`decision.reason`, `{ deny }`) unchanged so existing policy contracts and approval-dialog formatting are preserved.
- NFR-002: Do not add new files outside `docs/specifications/features/BUG-009/` and `docs/plans/BUG-009/`.

## Acceptance Criteria

- ACC-001: Calling `turn.step` multiple times in a row in `model-router` with the default suggest-only policy logs the fallback suggestion only once.
- ACC-002: Calling `turn.step` after the policy changes to a different decision logs the new message once.
- ACC-003: `sdlc-guard` interactive Bash and Edit/Write approvals and refusals forward or deny as before while emitting no `approval required`, `user approved`, `user refused`, or `approved by standing grant` log lines.
- ACC-004: `sdlc-guard` denials log a single `denied — <reason>` message with no `sdlc-guard:` prefix inside the log string.
- ACC-005: `plugins/model-router` and `plugins/sdlc-guard` tests, typecheck, and architecture checks pass.

## Edge Cases

- Multiple `MockRuntime` instances calling `register()` must not share dedup state (closure state inside `register()`, not module-level state).
- A denied action whose reason does not start with `sdlc-guard: ` passes through `withoutPrefix` unchanged.

## Dependencies

- None.

## Risks

- RISK-001 (low): Any external caller parsing `$.ui.log()` for `user approved` / `user refused` would no longer see those echoes; the approval dialog and tool call result remain the authoritative record.
