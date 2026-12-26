# APPR-001: In-Session Human Approval, Standing Grants, and Native Host Interaction

## Overview
Upgrade `agentic-sdlc-kit` so all human-gated questions, approvals, and command executions run inside the active CLI session across all 7 supported hosts (`claude-code`, `agy`, `cursor`, `opencode`, `codex`, `gemini`, `aider`), with `once` / `session` / `always` standing grants and honest trust-level attribution (`host-attested`, `hook-attested`, `agent-relayed`).

## Problem
1. `packages/cli/src/application/agent-tools/human-approval-tools.ts` uses deprecated `elicitInput()` (throws on `2026-07-28` MRTR requests and is swallowed silently), omits `mode: 'form'` and `enum` options, silently drops invalid answers, hardcodes `host: 'claude-code'`, and covers only 4 operations.
2. `plugins/sdlc-guard/policies/decision.ts` unconditionally denies `kit.human-only` Bash calls even in interactive sessions, and `dispatcher.ts` has no hook-attested single-use execution token.
3. No standing grant store (`once` / `session` / `always`) or `kit approvals` management CLI exists.
4. `packages/core/src/host-instructions/procedure.ts` directs agents to run `kit elicit <ID>` in Bash instead of `kit_elicit` / native question tools, and `targets.ts` lacks Codex MCP registration.
5. `@agentic-sdlc-kit/cockpit` (`termina-ui`) is an optional peer dependency of `@agentic-sdlc-kit/cli` (absent on global installs, causing silent fallback to raw `readline`), `.ai-kit/constitution/rules/ARCH-CLI-001.yml` is out of sync with `scripts/check-architecture.ts`, and `kit elicit --answers` without a file argument silently falls through into interactive mode.

## Reuse Decisions
| Capability | Decision | Evidence |
|---|---|---|
| Human-only command registry & actor resolution | extend | `packages/cli/src/application/human-only.ts:26-102` |
| MCP agent tool contracts & registry | extend | `packages/contracts/src/agent-tools/index.ts:19-125` |
| Project profile schema | extend | `packages/contracts/src/project/project-profile.ts:170-210` |
| Existing MCP approval bridge | extend | `packages/cli/src/application/agent-tools/human-approval-tools.ts:1-210` |
| MCP server tool registration | extend | `packages/cli/src/application/agent-tools/mcp-server.ts:47-189` |
| CLI dispatcher pre-dispatch gate | extend | `packages/cli/src/application/dispatcher.ts:169-180` |
| `sdlc-guard` decision & hook registration | extend | `plugins/sdlc-guard/policies/decision.ts:24-45`, `plugins/sdlc-guard/hooks/register.ts:115-225` |
| Host procedure & target installer | extend | `packages/core/src/host-instructions/procedure.ts:15-52`, `packages/core/src/host-instructions/targets.ts:16-258` |
| Standing grants & hook tokens | new | `packages/core/src/approval/grants.ts`, `packages/core/src/approval/hook-token.ts`, `packages/core/src/approval/pending-requests.ts` |
| Approvals management CLI | new | `packages/cli/src/commands/approvals.ts` |

## Scope

### In Scope
- Add `ADR-0060`, extend `ProjectProfileSchema` with optional `approvals` (`allowAlways`, `allowAgentRelayed`), and add strict schemas for `kit_elicit_exempt`, `kit_lesson_decide`, `kit_tune_decide`, `kit_admin_action`, and `kit_submit_approval`.
- Add pure + file-backed `grants.ts`, `hook-token.ts`, and `pending-requests.ts` under `packages/core/src/approval/` (contracts-only imports).
- Upgrade MCP approval bridge to support both MRTR (`inputRequired`/`acceptedContent`) and legacy (`elicitInput` with `mode: 'form'`), `enum` options, non-required optional questions, explicit error handling, dynamic `clientInfo.name` attribution, standing grant scopes (`once`/`session`/`always`), and typed confirm phrases for high-impact ops.
- Support hook-attested single-use 60s execution tokens in `dispatcher.ts` and switch interactive `sdlc-guard` `kit.human-only` verdicts to `ask` (keeping non-interactive `deny`).
- Add `kit approvals list | add | revoke`, update `procedure.ts` with per-host native question tool mappings (`AskUserQuestion`, `ask_question`, `question`, etc.), add Codex MCP target guidance in `targets.ts`, and document new tools in `README.md`.
- Move `@agentic-sdlc-kit/cockpit` (`termina-ui`) into `packages/cli/package.json` `dependencies` (always available on global installs), sync `.ai-kit/constitution/rules/ARCH-CLI-001.yml` with `scripts/check-architecture.ts`, and make `kit elicit --answers` fail explicitly when no file argument follows.

### Out of Scope
- Removing `HUMAN_ONLY_REGISTRY` or weakening non-interactive CI fail-closed behavior.
- Adding a separate external HTTP browser server.
- Fabricating `host-attested` trust for `agent-relayed` submissions.

## Acceptance Criteria
- ACC-001: Standing grants support `once`, `session`, and `always`; `'*'` matches normal ops and refuses high-impact ops unless exact-named; `agent-relayed` cannot mint `always` grants; `kit approvals revoke` immediately re-gates subsequent calls.
- ACC-002: `kit_elicit` emits `enum` options for closed questions, includes optional questions as non-required, rejects invalid enum answers loudly instead of dropping them, supports both MRTR `inputRequired` and legacy `elicitInput({ mode: 'form' })`, and attributes `host` from `clientInfo.name`.
- ACC-003: `kit_elicit_exempt`, `kit_lesson_decide`, `kit_tune_decide`, and `kit_admin_action` validate IDs/args before prompting, require typed confirmation phrases for high-impact actions, and honor exact-match standing grants.
- ACC-004: Interactive `sdlc-guard` classifies `kit.human-only` as `ask` (non-interactive stays `deny`), and `dispatcher.ts` consumes a matching single-use 60s hook token atomically while rejecting expired, mismatched, or replayed tokens with exit `3`.
- ACC-005: `kit_submit_approval` fails closed when `approvals.allowAgentRelayed` does not include the op, emits/validates host-neutral `interaction` payloads bound to `actionDigest`, and stamps `trustLevel: 'agent-relayed'`.
- ACC-006: `procedure.ts` names each host's native question tool and directs agents to use Kit MCP approval tools instead of asking for a separate terminal; `mcp-server.test.ts` registry/README sync tests, `kit-human-only.test.ts`, `kit journal APPR-001 --verify`, and `kit verify` pass.
- ACC-007: `@agentic-sdlc-kit/cockpit` is a regular dependency of `@agentic-sdlc-kit/cli` (so `termina-ui` is always available), `ARCH-CLI-001` allows `@agentic-sdlc-kit/cockpit`, and `kit elicit <ID> --answers` without a file path exits `1` with an explicit error instead of entering interactive mode.
